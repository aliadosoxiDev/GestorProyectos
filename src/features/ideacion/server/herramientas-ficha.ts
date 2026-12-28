import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { CambioPerfil, MensajeIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import {
  aplicarOperaciones,
  esCampoEditable,
  etiquetaCambio,
  sumarCambios,
  type CambioPedido,
  type ContextoEdicion,
} from "../domain/edicion";
import { operacionFichaSchema } from "../schemas";
import { textoObservaciones, textoVeredicto } from "../domain/validacion";

/** Lo que devuelve el validador para el borrador de la ficha. */
type Validar = (perfil: PerfilIdea) => Promise<ValidacionIdea>;

/** Lo que Hugo le cuenta al equipo al cambiar el nombre de una idea aprobada: lo que ya se generó no cambia solo. */
const AVISO_NOMBRE_APROBADA =
  "La idea sigue aprobada y el equipo puede deshacer el cambio. Dile que los formatos que ya se llenaron y la alternativa del modelo MGA conservan el nombre anterior: los formatos se vuelven a llenar desde su carpeta y la alternativa se corrige en el modelo.";

/**
 * Herramientas con que Hugo cambia la ficha desde el hilo. Trabajan sobre un
 * borrador del perfil que vive mientras dura el turno: al final, la función de
 * Inngest guarda el borrador junto con la respuesta, en la misma escritura.
 *
 * - `editarFicha` aplica operaciones que el código revisa contra la plantilla
 *   (`aplicarOperaciones`). Lo rechazado vuelve con su motivo para que Hugo lo
 *   corrija en el mismo turno.
 * - `validarFicha` pasa el borrador por el validador de la ideación, una vez
 *   por turno: es la llamada más cara.
 *
 * Si la idea no está en revisión (ya se aprobó), las dos se niegan y el cambio
 * pide otra versión con `rehacerIdea`. La excepción es el nombre: con
 * `nombreEditable`, `editarFicha` lo reescribe en la idea aprobada.
 */
export function herramientasFicha({
  perfil,
  editable,
  nombreEditable = false,
  contexto,
  validar,
  alEditar,
}: {
  perfil: PerfilIdea;
  editable: boolean;
  /** La idea ya está aprobada y todavía se le puede cambiar el nombre, y nada más. */
  nombreEditable?: boolean;
  /** Se lee en cada llamada: las URL del turno crecen a medida que Hugo busca. */
  contexto: () => ContextoEdicion;
  validar: Validar;
  /** Recibe las reescrituras de texto acumuladas, para verlas escribirse en la ficha. */
  alEditar?: (cambios: CambioPedido[]) => Promise<void>;
}) {
  let borrador = perfil;
  let cambios: CambioPerfil[] = [];
  let validacion: NonNullable<MensajeIdea["validacion"]> | null = null;
  let perfilValidado: PerfilIdea | null = null;

  const noEditable = {
    error: "La idea ya no está en revisión (se aprobó): la ficha no se cambia aquí. Si el equipo quiere el cambio, llama a rehacerIdea.",
  };

  const editarFicha = tool({
    description:
      "Cambia la ficha de la idea sin rehacerla. Recibe una lista de operaciones que se aplican en orden: " +
      "reescribir un campo de texto (o un elemento de una lista por su posición), agregar o quitar causas, efectos, objetivos específicos, productos o datos por confirmar (vacios), " +
      "poner o quitar la cifra de población con su fuente, el costo estimado con su base, agregar o quitar fuentes, alineación con planes y soportes, y corregir el título, el archivo o lo que aporta una fuente sin mover su posición (corregirFuente). " +
      "Cada cifra va con su fuente: una URL de la investigación o de tus búsquedas, o el nombre exacto de un documento del expediente o de la biblioteca, y su cita [n] junto al dato en el texto según su posición desde 1 en fuentes (agrégala antes con agregarFuente si no está; nunca pongas [n] en nombre ni en localizacion). " +
      "Devuelve lo aplicado, lo rechazado con su motivo (corrígelo y vuelve a llamar) y avisos de lo que el cambio arrastra. " +
      "Las posiciones de una lista cambian al agregar o quitar: usa las que devuelve la llamada.",
    inputSchema: z.object({ operaciones: z.array(operacionFichaSchema).min(1) }),
    execute: async ({ operaciones }) => {
      if (!editable && !nombreEditable) return noEditable;
      if (!editable && operaciones.some((op) => op.operacion !== "reescribir" || op.campo !== "nombre")) {
        return { error: "La idea ya está aprobada: aquí solo se cambia el nombre y no apliqué nada. Si el equipo pidió cambiar algo más, llama a rehacerIdea con todo el pedido." };
      }
      const resultado = aplicarOperaciones(borrador, operaciones, contexto());
      borrador = resultado.perfil;
      cambios = sumarCambios(cambios, resultado.cambios);

      const reescrituras = cambios.flatMap((c): CambioPedido[] =>
        !c.operacion && esCampoEditable(c.campo) ? [{ campo: c.campo, indice: c.indice, texto: c.despues }] : [],
      );
      if (alEditar && reescrituras.length > 0) await alEditar(reescrituras);

      // Las listas que tocó, como quedaron, para que las posiciones siguientes sean las de ahora.
      const tocadas = new Set(resultado.cambios.map((c) => c.campo));
      const listas = {
        ...(tocadas.has("causas") ? { causas: borrador.causas } : {}),
        ...(tocadas.has("efectos") ? { efectos: borrador.efectos } : {}),
        ...(tocadas.has("objetivosEspecificos") ? { objetivosEspecificos: borrador.objetivosEspecificos } : {}),
        ...(tocadas.has("productos") ? { productos: borrador.alternativa.productos } : {}),
        ...(tocadas.has("vacios") ? { vacios: borrador.vacios } : {}),
        ...(tocadas.has("fuentes") ? { fuentes: borrador.fuentes } : {}),
        ...(tocadas.has("alineacion") ? { alineacion: borrador.alineacion } : {}),
        ...(tocadas.has("soportes") ? { soportes: borrador.soportes } : {}),
      };
      return {
        aplicados: resultado.cambios.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion)),
        rechazos: resultado.rechazos.map((r) => ({ operacion: r.n, motivo: r.motivo })),
        avisos: !editable && resultado.cambios.length > 0 ? [...resultado.avisos, AVISO_NOMBRE_APROBADA] : resultado.avisos,
        ...(Object.keys(listas).length > 0 ? { listas } : {}),
      };
    },
  });

  const validarFicha = tool({
    description:
      "Pasa la ficha, con los cambios que hiciste en este turno, por el validador de la ideación: problema, coherencia, territorio, clasificación, evidencia, soportes y alcance. " +
      "Úsala una vez, al final, cuando cambiaste cifras, fuentes o la lista de causas, efectos u objetivos. No hace falta para cambios de redacción. " +
      "Su dictamen reemplaza el de la idea. Si deja observaciones graves, cuéntaselas al equipo y propón cómo resolverlas.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!editable) return noEditable;
      if (validacion) return { error: "Ya validaste la ficha en este turno. Cuéntale al equipo el dictamen." };
      const dictamen = await validar(borrador);
      validacion = { dictamen, cambiosRevisados: cambios.length };
      perfilValidado = borrador;
      return { pasa: dictamen.pasa, veredicto: textoVeredicto(dictamen), dictamen: textoObservaciones(dictamen), siguiente: "Cuenta el dictamen y propón los arreglos. No cambies la ficha por estas observaciones si el equipo no pidió corregirlas." };
    },
  });

  return {
    herramientas: { editarFicha, validarFicha },
    /** Cómo quedó la ficha al final del turno. */
    resultado: () => ({ perfil: borrador, cambios, validacion, perfilValidado }),
  };
}
