import { randomUUID } from "node:crypto";
import { NonRetriableError } from "inngest";
import { claveUrl } from "@/features/ideacion/investigacion";
import { conservarEdicionesDelEquipo } from "@/features/presupuesto/conservar-ediciones";
import { guardarPresupuesto } from "@/features/presupuesto/data/guardar-presupuesto";
import { marcarArmando } from "@/features/presupuesto/data/marcar-armando";
import { marcarFallido } from "@/features/presupuesto/data/marcar-fallido";
import { obtenerInsumosPresupuesto } from "@/features/presupuesto/data/obtener-insumos-presupuesto";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import {
  aplicarPrecios,
  preciosPendientes,
  presupuestoDePropuesta,
  reutilizarPreciosCalculados,
} from "@/features/presupuesto/propuesta";
import { presupuestoSchema } from "@/features/presupuesto/schemas";
import { proponerPresupuesto } from "@/features/presupuesto/server/agente-presupuestador";
import { buscarPrecios, PRECIOS_POR_LOTE } from "@/features/presupuesto/server/buscar-precios";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { presupuestoSolicitado } from "../events";

/** La fecha de hoy en Colombia (AAAA-MM-DD), para las consultas de precios. */
const hoyEnColombia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

/** Veces que se vuelve a leer y a guardar si el equipo guardó mientras Hugo trabajaba. */
const INTENTOS_GUARDADO = 3;

/**
 * Hugo arma el presupuesto de un proyecto en Estructuración:
 *   expediente y ficha → partidas con lo que trae el expediente → precios
 *   que faltan buscados en internet, por lotes → guardado sin pisar lo que
 *   escribió el equipo.
 *
 * Las cuentas no las hace el modelo: el presupuesto solo guarda insumos y
 * `features/presupuesto/calculo.ts` saca los totales. El cronograma se arma
 * aparte (paso 3 del plan): aquí se conserva el que hubiera.
 */
export const armarPresupuestoFn = inngest.createFunction(
  {
    id: "armar-presupuesto",
    triggers: [presupuestoSolicitado],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { proyectoId } = event.data.event.data as { proyectoId: string };
      await marcarFallido({ proyectoId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { proyectoId } = event.data;

    await step.run("marcar-armando", () => marcarArmando(proyectoId));

    // La fecha sale del paso para que sea la misma si Inngest repite la función.
    const propuesto = await step.run("proponer-presupuesto", async () => {
      const insumos = await obtenerInsumosPresupuesto(proyectoId);
      if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
      try {
        const resultado = await proponerPresupuesto(insumos);
        const fecha = hoyEnColombia();
        const presupuesto = reutilizarPreciosCalculados(
          insumos.anterior,
          presupuestoDePropuesta(resultado.propuesta, {
            anterior: insumos.anterior,
            documentos: insumos.documentos.map((d) => d.nombre),
            fecha,
            nuevoId: randomUUID,
          }),
        );
        return {
          presupuesto,
          fecha,
          observaciones: resultado.propuesta.observaciones,
          modelo: resultado.modelo,
          omitidos: resultado.omitidos,
          usage: resultado.usage,
        };
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    });

    // Los lotes corren en paralelo: cada uno es un paso y un reintento no repite los demás.
    const pendientes = preciosPendientes(propuesto.presupuesto);
    const lotes = Array.from({ length: Math.ceil(pendientes.length / PRECIOS_POR_LOTE) }, (_, i) =>
      pendientes.slice(i * PRECIOS_POR_LOTE, (i + 1) * PRECIOS_POR_LOTE),
    );
    const buscados = await Promise.all(
      lotes.map((lote, i) =>
        step.run(`buscar-precios-${i + 1}`, async () => {
          const insumos = await obtenerInsumosPresupuesto(proyectoId);
          if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
          try {
            return await buscarPrecios(insumos.proyecto, lote);
          } finally {
            await flushTelemetria();
          }
        }),
      ),
    );

    const consultadas = new Set(buscados.flatMap((b) => b?.fuentes ?? []).map(claveUrl).filter((u) => u !== null));
    const { presupuesto, descartados } = aplicarPrecios(
      propuesto.presupuesto,
      buscados.flatMap((b) => b?.precios ?? []),
      { fecha: propuesto.fecha, verificada: (url) => consultadas.has(claveUrl(url) ?? "") },
    );
    if (descartados > 0) console.warn(`armar-presupuesto: ${descartados} precios sin una página consultada o de un elemento que no estaba pendiente`);

    const sinBuscar = buscados.some((b) => b === null);
    const observaciones = [
      ...propuesto.observaciones,
      ...(pendientes.length > 0 && sinBuscar
        ? ["Los precios que no trae el expediente no se buscaron: el proveedor de IA activo no busca en internet."]
        : []),
    ];

    return step.run("guardar-presupuesto", async () => {
      const valido = presupuestoSchema.parse(presupuesto);
      const corrida = {
        modelo: propuesto.modelo,
        tokensEntrada: propuesto.usage.entrada + buscados.reduce((t, b) => t + (b?.usage.entrada ?? 0), 0),
        tokensSalida: propuesto.usage.salida + buscados.reduce((t, b) => t + (b?.usage.salida ?? 0), 0),
        observaciones,
        documentosOmitidos: propuesto.omitidos,
      };
      // Si el equipo guardó mientras Hugo trabajaba, se vuelve a leer y se respeta su cambio.
      for (let intento = 0; intento < INTENTOS_GUARDADO; intento++) {
        const actual = await obtenerPresupuesto(proyectoId);
        const guardado = await guardarPresupuesto({
          proyectoId,
          presupuesto: actual?.presupuesto ? conservarEdicionesDelEquipo(actual.presupuesto, valido) : valido,
          cronograma: actual?.cronograma ?? { actividades: [] },
          version: actual?.version ?? 0,
          editadoPor: null,
          corrida,
        });
        if (guardado.guardado) {
          return { version: guardado.version, pendientes: pendientes.length, buscados: buscados.reduce((t, b) => t + (b?.busquedas ?? 0), 0) };
        }
      }
      throw new Error("El presupuesto cambió varias veces mientras Hugo lo guardaba");
    });
  },
);
