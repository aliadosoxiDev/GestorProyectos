import { NonRetriableError } from "inngest";
import type { ValidacionFormulacion } from "@/db/schema";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { GRUPOS, type Grupo, type IdGrupo } from "@/features/formulacion/capitulos";
import { avanzarFormulacion } from "@/features/formulacion/data/avanzar-formulacion";
import { guardarFormulacion, type ConsumoFormulacion } from "@/features/formulacion/data/guardar-formulacion";
import { marcarFormulacionFallida } from "@/features/formulacion/data/marcar-formulacion-fallida";
import { obtenerInsumosFormulacion } from "@/features/formulacion/data/obtener-insumos-formulacion";
import type { SalidaGrupo } from "@/features/formulacion/schemas";
import { redactarGrupo, RespuestaCortadaError } from "@/features/formulacion/server/agente-formulador";
import { validarDocumento } from "@/features/formulacion/server/agente-validador";
import { armarPdf } from "@/features/formulacion/server/armar-pdf";
import { CompiladorNoConfiguradoError, DocumentoNoCompilaError } from "@/lib/documentos/compilador-latex";
import { revisarFuentes } from "@/features/formulacion/fuentes";
import { revisarPorConfirmar } from "@/features/formulacion/por-confirmar";
import { huellasInsumos, insumosCambiados, mensajeInsumosCambiados } from "@/features/formulacion/huella-insumos";
import { conDatosDeEstructuracion } from "@/features/formulacion/presupuesto";
import { contextoFormulacion, fuentesConocidas } from "@/features/formulacion/server/contexto";
import {
  armarDocumento,
  cambiosDelHilo,
  dictamen,
  grupoDelDocumento,
  gruposACorregir,
  MAX_RONDAS,
  observacionesDelGrupo,
} from "@/features/formulacion/validacion";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { formulacionSolicitada } from "../events";

type Redaccion = { salida: SalidaGrupo; modelo: string; omitidos: string[]; usage: ConsumoFormulacion };
type Revision = { validacion: ValidacionFormulacion; usage: ConsumoFormulacion };

/** Parte del presupuesto de contexto para la biblioteca: normativa, plantillas y el ejemplo de documento técnico. */
const PROPORCION_REFERENCIA = 0.4;

/**
 * Agente formulador con validador:
 *   planteamiento (datos generales, problema, objetivos y árboles) → los demás
 *   grupos de capítulos en paralelo → validador → (si no pasa, se corrigen los
 *   grupos observados, una vez) → PDF con el servicio LaTeX → revisión humana.
 *
 * Cada grupo es un `step.run`: si uno falla, Inngest reintenta solo ese y no
 * vuelve a pagar los demás. El primero escribe el caché del contexto y los
 * otros lo leen. La revisión humana la registra la Server Action, y pedir
 * ajustes lanza otra formulación basada en esta.
 */
export const formularDocumentoFn = inngest.createFunction(
  {
    id: "formular-documento",
    triggers: [formulacionSolicitada],
    retries: 2,
    // Inngest cuenta steps, no corridas: con límite 1 los grupos en paralelo
    // irían uno por uno. Que no corran dos formulaciones del mismo proyecto lo
    // asegura el índice `formulaciones_una_en_proceso_uq`.
    concurrency: { key: "event.data.proyectoId", limit: GRUPOS.length - 1 },
    onFailure: async ({ event, error }) => {
      const { formulacionId } = event.data.event.data as { formulacionId: string };
      await marcarFormulacionFallida({ formulacionId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { formulacionId, proyectoId } = event.data;
    const preferencias = await step.run("preferencias-proyecto", () => preferenciasProyecto(proyectoId));
    // Los criterios aprobados de la línea del proyecto: se fijan al empezar, como las preferencias.
    const criterios = await step.run("criterios-linea", () => criteriosParaProyecto(proyectoId));

    // Si la formulación ya no está en proceso (se dio por vencida y quizá ya hay otra), la corrida para.
    const avanzar = async (valores: Omit<Parameters<typeof avanzarFormulacion>[0], "formulacionId">) => {
      if (!(await avanzarFormulacion({ formulacionId, ...valores }))) {
        throw new NonRetriableError(`La formulación ${formulacionId} ya no está en proceso`);
      }
    };

    const leerInsumos = async () => {
      const datos = await obtenerInsumosFormulacion(formulacionId);
      if (!datos) throw new NonRetriableError(`La formulación ${formulacionId} o su proyecto no existen`);
      return datos;
    };

    // La versión de los insumos con la que se redacta toda la corrida. Cada paso vuelve a leer la
    // base (las salidas de los pasos deben ser pequeñas), así que si algo cambió se detiene: seguir
    // dejaría capítulos escritos con cifras distintas.
    const fijadas = await step.run("fijar-insumos", async () => huellasInsumos(await leerInsumos()));
    const insumos = async () => {
      const datos = await leerInsumos();
      const cambiados = insumosCambiados(fijadas, huellasInsumos(datos));
      if (cambiados.length > 0) throw new NonRetriableError(mensajeInsumosCambiados(cambiados));
      return datos;
    };

    const redactar = (
      grupo: Grupo,
      ronda: number,
      planteamiento: SalidaGrupo | null,
      correccion: { previo: SalidaGrupo; observaciones: string } | null,
      hilo: readonly string[] = [],
    ) =>
      step.run(`redactar-${ronda}-${grupo.id}`, async (): Promise<Redaccion> => {
        await avanzar({ estado: "redactando", rondas: ronda });
        const datos = await insumos();
        try {
          const contexto = await contextoFormulacion(datos, { proporcionReferencia: PROPORCION_REFERENCIA });
          const r = await redactarGrupo({
            contexto,
            grupo,
            proyectoId,
            indicaciones: [preferencias, criterios, datos.indicaciones].filter(Boolean).join("\n\n") || null,
            planteamiento,
            anterior: datos.anterior,
            correccion,
            ronda,
            hilo,
          });
          // Las tablas de presupuesto y cronograma y la duración salen de Estructuración, no del modelo.
          return { ...r, salida: conDatosDeEstructuracion(r.salida, datos.presupuesto), omitidos: contexto.omitidos };
        } catch (err) {
          if (err instanceof ExpedienteDemasiadoGrandeError || err instanceof RespuestaCortadaError) {
            throw new NonRetriableError(err.message);
          }
          throw err;
        } finally {
          await flushTelemetria();
        }
      });

    const usos: ConsumoFormulacion[] = [];

    // Ronda 1: el planteamiento primero (escribe el caché y fija el hilo), los demás en paralelo.
    const [primero, ...resto] = GRUPOS;
    const planteamiento = await redactar(primero, 1, null, null);
    const demas = await Promise.all(resto.map((g) => redactar(g, 1, planteamiento.salida, null)));
    const salidas: Partial<Record<IdGrupo, SalidaGrupo>> = { [primero.id]: planteamiento.salida };
    resto.forEach((g, i) => (salidas[g.id] = demas[i].salida));
    usos.push(planteamiento.usage, ...demas.map((d) => d.usage));

    let documento = armarDocumento(salidas);
    let validacion: ValidacionFormulacion | null = null;
    let ronda = 1;
    // Lo que cambió el planteamiento al corregirse, para medir cuántas veces se rehace todo y por qué.
    let hilo: string[] = [];

    while (true) {
      const numero = ronda;
      const actual = documento;
      const porGrupo = { ...salidas };
      const revision: Revision = await step.run(`validar-${numero}`, async (): Promise<Revision> => {
        await avanzar({ estado: "validando" });
        const datos = await insumos();
        try {
          const contexto = await contextoFormulacion(datos, { proporcionReferencia: PROPORCION_REFERENCIA });
          const r = await validarDocumento({ contexto, documento: actual, proyectoId, ronda: numero });
          // Las fuentes de las tablas y los vacíos se revisan con código: no cuesta una llamada y no se escapa ninguno.
          const propias = [...revisarFuentes(actual, fuentesConocidas(datos)), ...revisarPorConfirmar(porGrupo)];
          return { ...r, validacion: dictamen({ ...r.validacion, observaciones: [...r.validacion.observaciones, ...propias] }) };
        } catch (err) {
          if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
          throw err;
        } finally {
          await flushTelemetria();
        }
      });
      validacion = revision.validacion;
      usos.push(revision.usage);

      const grupos = gruposACorregir(validacion);
      if (ronda >= MAX_RONDAS || grupos.length === 0) break;

      // Se corrigen solo los grupos observados, el planteamiento primero. Si al corregirlo cambia
      // lo que los demás recibieron de él (árboles, nombre corto, duración u objetivos), se rehacen todos.
      ronda++;
      const siguiente = ronda;
      const observada = validacion;
      const corregir = (g: Grupo, plant: SalidaGrupo | null, cambios: readonly string[]) =>
        redactar(
          g,
          siguiente,
          plant,
          {
            previo: porGrupo[g.id] ?? grupoDelDocumento(actual, g),
            observaciones: observacionesDelGrupo(observada, g, { hiloCambiado: cambios.length > 0 }),
          },
          cambios,
        );
      let plant = salidas[primero.id]!;
      let cambios: string[] = [];
      if (grupos.some((g) => g.id === primero.id)) {
        const nuevo = await corregir(primero, null, []);
        cambios = cambiosDelHilo(nuevo.salida, plant);
        hilo = cambios;
        salidas[primero.id] = plant = nuevo.salida;
        usos.push(nuevo.usage);
      }
      const otros = cambios.length > 0 ? resto : grupos.filter((g) => g.id !== primero.id);
      const corregidos = await Promise.all(otros.map((g) => corregir(g, plant, cambios)));
      otros.forEach((g, i) => (salidas[g.id] = corregidos[i].salida));
      usos.push(...corregidos.map((c) => c.usage));
      documento = armarDocumento(salidas);
    }

    const final = documento;
    const pdfPath = await step.run("compilar", async () => {
      await avanzar({ estado: "compilando" });
      // El documento ya quedó redactado con una sola versión: aquí no se compara.
      const { proyecto } = await leerInsumos();
      try {
        return await armarPdf({ proyecto, formulacionId, documento: final });
      } catch (err) {
        if (err instanceof DocumentoNoCompilaError || err instanceof CompiladorNoConfiguradoError) {
          throw new NonRetriableError(err.message);
        }
        throw err;
      }
    });

    const suma = (campo: keyof ConsumoFormulacion) => usos.reduce((total, u) => total + u[campo], 0);
    await step.run("guardar", async () => {
      const guardada = await guardarFormulacion({
        formulacionId,
        documento: final,
        validacion: validacion!,
        rondas: ronda,
        modelo: planteamiento.modelo,
        omitidos: planteamiento.omitidos,
        pdfPath,
        consumo: { entrada: suma("entrada"), salida: suma("salida"), cacheLectura: suma("cacheLectura"), cacheEscritura: suma("cacheEscritura") },
      });
      if (!guardada) throw new NonRetriableError(`La formulación ${formulacionId} ya no está en proceso`);
    });

    return { formulacionId, rondas: ronda, pasa: validacion!.pasa, hilo };
  },
);
