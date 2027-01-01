import { prepararPropuesta, prepararCronograma, integrarEquipo, finalizarArmado } from "@/features/presupuesto/server/armado";

import { citaDelExpediente } from "@/features/presupuesto/domain/cita-expediente";
import { NonRetriableError } from "inngest";
import { claveUrl } from "@/lib/url";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { MINUTOS_PARA_ARMAR } from "@/features/presupuesto/domain/estado";
import { armadoSigue } from "@/features/presupuesto/data/armado-sigue";
import { marcarFallido } from "@/features/presupuesto/data/marcar-fallido";
import { obtenerAlcancePresupuesto } from "@/features/presupuesto/data/obtener-alcance-presupuesto";
import { textoAlcancePresupuestador } from "@/features/presupuesto/domain/alcance-presupuesto";
import { obtenerInsumosPresupuesto } from "@/features/presupuesto/data/obtener-insumos-presupuesto";
import { obtenerProyectoDelPresupuesto } from "@/features/presupuesto/data/obtener-proyecto-del-presupuesto";
import { aplicarPrecios, observacionCargosPorCotizar, preciosPendientes } from "@/features/presupuesto/domain/propuesta";
import { matrizDePropuesta, observacionesDeRiesgos } from "@/features/presupuesto/domain/propuesta-riesgos";
import { proponerCronograma, proponerPresupuesto, proponerRiesgos } from "@/features/presupuesto/server/agente-presupuestador";
import { buscarPrecios, PRECIOS_POR_LOTE } from "@/features/presupuesto/server/buscar-precios";
import { revisarRepetidos } from "@/features/presupuesto/server/revisar-repetidos";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { conDetencion } from "../con-detencion";
import { datosProyectoCambiados, presupuestoCancelado, presupuestoSolicitado } from "../events";
/** Veces que se vuelve a leer y a guardar si el equipo guardó mientras Hugo trabajaba. */
const INTENTOS_GUARDADO = 3;

/**
 * Hugo arma el presupuesto y el cronograma de un proyecto en Estructuración:
 *   expediente y ficha → partidas con lo que trae el expediente → a la par,
 *   el cronograma con los componentes y los precios que faltan buscados en
 *   internet, por lotes → meses de gerencia, interventoría y fiducia desde el
 *   cronograma → la dotación escolar cotizada con la cuenta del simulador de
 *   Colombia Compra → en Reconstrucción, la matriz de riesgos que sustenta el
 *   contingente (Anexo 7) → guardado sin pisar lo que escribió el equipo.
 *
 * Las cuentas no las hace el modelo: el presupuesto solo guarda insumos y
 * `features/presupuesto/domain/calculo.ts` saca los totales.
 */
export const armarPresupuestoFn = inngest.createFunction(
  {
    id: "armar-presupuesto",
    triggers: [presupuestoSolicitado],
    cancelOn: [{ event: presupuestoCancelado, match: "data.corrida" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    // Una corrida que pasa del tope se cancela, y la página la da por perdida (`features/presupuesto/domain/estado.ts`).
    timeouts: { finish: `${MINUTOS_PARA_ARMAR}m` },
    onFailure: async ({ event, error }) => {
      const { proyectoId, corrida } = event.data.event.data as { proyectoId: string; corrida?: string };
      await marcarFallido({ proyectoId, corrida: corrida ? new Date(corrida) : undefined, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { proyectoId } = event.data;
    const corridaActual = event.data.corrida ? new Date(event.data.corrida) : undefined;
    /** Corta la llamada al modelo si el equipo detiene esta corrida. */
    const vigilada = <T>(trabajo: (abortSignal: AbortSignal) => Promise<T>) =>
      conDetencion(() => armadoSigue({ proyectoId, corrida: corridaActual }), trabajo);
    const preferencias = await step.run("preferencias-proyecto", () => preferenciasProyecto(proyectoId));
    // Los criterios aprobados de la línea del proyecto: se fijan al empezar, como las preferencias.
    const criterios = await step.run("criterios-linea", () => criteriosParaProyecto(proyectoId));
    // Un cambio del alcance confirmado mientras Hugo trabaja no entra: el presupuesto queda marcado para actualizar.
    const alcance = await step.run("alcance-vigente", () => obtenerAlcancePresupuesto(proyectoId));
    const indicaciones = [preferencias, criterios, textoAlcancePresupuestador(alcance)].filter(Boolean).join("\n\n");

    // La fecha sale del paso para que sea la misma si Inngest repite la función.
    const proponer = async (faltantes: string[] = []) => {
      const insumos = await obtenerInsumosPresupuesto(proyectoId);
      if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
      try {
        const resultado = await vigilada((abortSignal) => proponerPresupuesto(insumos, indicaciones, abortSignal, faltantes));
        return await prepararPropuesta(insumos, alcance, resultado, async (presupuesto) => {
          // Si la revisión falla, el presupuesto sigue: quedan los avisos de doble conteo.
          return vigilada((abortSignal) => revisarRepetidos(proyectoId, presupuesto, resultado.propuesta.observaciones, abortSignal)).catch((err: unknown) => {
            if (err instanceof NonRetriableError) throw err;
            console.warn("armar-presupuesto: no se pudo revisar si hay ítems repetidos:", err);
            return { pares: [], usage: { entrada: 0, salida: 0 } };
          });
        });
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    };
    const primero = await step.run("proponer-presupuesto", () => proponer());
    // Un ítem que falta baja el total sin que se note: se pide otra vez diciendo cuáles. Va en su paso porque cada uno tiene 300 s.
    // Una corrida que empezó antes de este cambio no trae `faltan`.
    const segundo = primero.faltan?.length ? await step.run("completar-presupuesto", () => proponer(primero.faltan)) : null;
    const conItems = (p: typeof primero) => p.presupuesto.componentes.some((c) => c.partidas.length > 0);
    // Uno vacío solo cuenta un faltante ("todo"), y empataba con uno bueno al que le faltaba algo.
    const propuesto =
      segundo && (conItems(primero) ? conItems(segundo) && segundo.faltan.length < primero.faltan.length : conItems(segundo))
        ? { ...segundo, usage: { entrada: primero.usage.entrada + segundo.usage.entrada, salida: primero.usage.salida + segundo.usage.salida } }
        : primero;
    // En cero parecería un presupuesto terminado. Con el error, el equipo ve que falló y conserva el anterior.
    if (propuesto.presupuesto.componentes.every((c) => c.partidas.length === 0)) {
      throw new NonRetriableError("Hugo no propuso ningún ítem para el presupuesto. Vuelve a armarlo y, si se repite, dile en el chat qué se compra.");
    }

    // Los lotes corren en paralelo: cada uno es un paso y un reintento no repite los demás.
    const sinPrecio = preciosPendientes(propuesto.presupuesto);
    // Fuera de mobiliario educativo, gerencia e interventoría esperan cotizaciones y no se buscan.
    const porCotizar = propuesto.conHonorarios ? [] : sinPrecio.filter((p) => p.tipo === "integrante");
    const pendientes = sinPrecio.filter((p) => !porCotizar.includes(p));
    const lotes = Array.from({ length: Math.ceil(pendientes.length / PRECIOS_POR_LOTE) }, (_, i) =>
      pendientes.slice(i * PRECIOS_POR_LOTE, (i + 1) * PRECIOS_POR_LOTE),
    );
    // El cronograma necesita los componentes y corre a la par de la búsqueda de precios.
    const cronogramaPropuesto = step.run("proponer-cronograma", async () => {
      const insumos = await obtenerInsumosPresupuesto(proyectoId);
      if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
      try {
        const resultado = await vigilada((abortSignal) => proponerCronograma(insumos, propuesto.presupuesto, indicaciones, abortSignal));
        const cronograma = prepararCronograma(insumos, propuesto, resultado.propuesta);
        return { cronograma, observaciones: resultado.propuesta.observaciones, usage: resultado.usage };
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    });
    const busquedas = Promise.all(
      lotes.map((lote, i) =>
        step.run(`buscar-precios-${i + 1}`, async () => {
          const proyecto = await obtenerProyectoDelPresupuesto(proyectoId);
          if (!proyecto) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
          try {
            return await vigilada((abortSignal) => buscarPrecios(proyecto, lote, abortSignal));
          } finally {
            await flushTelemetria();
          }
        }),
      ),
    );
    const [propuestaCronograma, buscados] = await Promise.all([cronogramaPropuesto, busquedas]);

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
      ...propuestaCronograma.observaciones,
      ...observacionCargosPorCotizar(porCotizar),
      ...buscados.flatMap((b) => b?.observacionesMercado ?? []),
      ...(pendientes.length > 0 && sinBuscar
        ? ["Los precios que no trae el expediente no se buscaron: el proveedor de IA activo no busca en internet."]
        : []),
    ];

    /** Lo de Hugo con lo que dejó el equipo, cotizado con el simulador. */
    const conLoDelEquipo = async () => {
      return integrarEquipo(proyectoId, presupuesto, propuestaCronograma.cronograma, propuesto.lugar, alcance);
    };

    // La matriz sustenta el contingente, pero no vale perder el presupuesto por ella: si falla, se dice y se sigue.
    const valoracion = await step
      .run("valorar-riesgos", async () => {
        // El Anexo 7 es de OXI-R. La modalidad ordinaria no lo pide, y se mira antes de descargar el expediente.
        const proyecto = await obtenerProyectoDelPresupuesto(proyectoId);
        if (proyecto && proyecto.modalidad !== "oxi_reconstruccion") return null;
        const insumos = proyecto && (await obtenerInsumosPresupuesto(proyectoId));
        if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
        try {
          const { cotizado, cronograma } = await conLoDelEquipo();
          const { propuesta, bases, usage } = await vigilada((abortSignal) =>
            proponerRiesgos(insumos, cotizado.presupuesto, cronograma, indicaciones, abortSignal),
          );
          const delExpediente = citaDelExpediente(insumos.documentos.map((d) => d.nombre));
          const matriz = matrizDePropuesta(propuesta, { bases, delExpediente });
          return { matriz, observaciones: observacionesDeRiesgos(propuesta, matriz), usage };
        } finally {
          await flushTelemetria();
        }
      })
      .catch((err: unknown) => {
        console.error("armar-presupuesto: no se pudo valorar los riesgos:", err);
        return {
          matriz: null,
          observaciones: ["No se pudo armar la matriz de riesgos del contingente. Vuelve a armar el presupuesto para intentarlo otra vez."],
          usage: { entrada: 0, salida: 0 },
        };
      });

    const guardado = await step.run("guardar-presupuesto", async () => {
      const usos = [propuesto.usage, propuestaCronograma.usage, valoracion?.usage ?? { entrada: 0, salida: 0 }, ...buscados.map((b) => b?.usage ?? { entrada: 0, salida: 0 })];
      const corrida = {
        modelo: propuesto.modelo,
        tokensEntrada: usos.reduce((t, u) => t + u.entrada, 0),
        tokensSalida: usos.reduce((t, u) => t + u.salida, 0),
        documentosOmitidos: propuesto.omitidos,
      };
      // Si el equipo guardó mientras Hugo trabajaba, se vuelve a leer y se respeta su cambio.
      for (let intento = 0; intento < INTENTOS_GUARDADO; intento++) {
        if (!(await armadoSigue({ proyectoId, corrida: corridaActual }))) throw new NonRetriableError("El armado del presupuesto se detuvo");
        const { actual, cronograma, cotizado } = await conLoDelEquipo();
        const guardado = await finalizarArmado(proyectoId, {actual, cronograma, cotizado}, valoracion, observaciones, corrida, {soloSiArma: {corrida: corridaActual}});
        if (guardado.guardado) {
          return { version: guardado.version, pendientes: pendientes.length, buscados: buscados.reduce((t, b) => t + (b?.busquedas ?? 0), 0) };
        }
      }
      throw new Error("El presupuesto cambió varias veces mientras Hugo lo guardaba");
    });
    // El documento técnico en revisión muestra las tablas del presupuesto: se pone al día.
    await step.sendEvent("datos-cambiados", datosProyectoCambiados.create({ proyectoId }));
    return guardado;
  },
);
