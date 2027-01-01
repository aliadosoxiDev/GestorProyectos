import "server-only";
import { z } from "zod";
import { expedienteConMetadatos } from "@/db/expediente";
import type { TablaDeDatos } from "@/db/schema";
import { motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { CertificadoDesactualizadoError } from "@/features/certificados/data/guardar-certificado";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerInsumosCertificados } from "@/features/certificados/data/obtener-insumos-certificados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import { nombreCertificado, tipoCertificado } from "@/features/certificados/domain/catalogo";
import { motivoParaNoRecibir } from "@/features/certificados/domain/entrega";
import { sinTerminar } from "@/features/certificados/domain/estados";
import { PaqueteDesactualizadoError } from "@/features/certificados/domain/ficha-maestra";
import { motivoParaNoPreparar } from "@/features/certificados/domain/preparar";
import { certificadoRedactadoSchema, redactarCertificadosSchema, type SalidaCertificado } from "@/features/certificados/schemas";
import { lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { herramientasTablas } from "@/features/certificados/server/anexo-excel";
import { lanzarPropuestaCertificados } from "@/features/certificados/server/lanzar-certificados";
import { guiaParaClaude, parsearVersionCertificado, recibirDeClaude } from "@/features/certificados/server/redactar-en-claude";
import { textoPlano } from "@/features/conversaciones/domain/palabras-busqueda";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { correr, DESAPARECIO, deProyecto, esquemaDe, porTramos, type HerramientaMcp } from "./herramienta-mcp";

const CARPETA = "La carpeta Certificados del proyecto, en la app.";

const CAMPO_DOCUMENTO = {
  documento: z.string().trim().min(1).max(300).describe("El nombre del certificado o la solicitud, como sale en leerCertificados."),
};

/** El documento del paquete que nombró Claude, si el paquete recibe documentos ahora. */
async function elegirDocumento(proyectoId: string, nombre: string) {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return DESAPARECIO;
  const cerrado = motivoProyectoCerrado(estado);
  if (cerrado) return { error: cerrado };
  const paquete = await listarCertificados(proyectoId);
  const motivo = motivoParaNoRecibir(paquete);
  if (motivo) return { error: motivo };

  const documentos = paquete.certificados.flatMap((c) => {
    const tipo = tipoCertificado(c.tipo);
    return tipo && !c.descartado ? [{ fila: c, nombre: nombreCertificado(tipo, c.ambito) }] : [];
  });
  const buscado = textoPlano(nombre);
  const exactos = documentos.filter((d) => textoPlano(d.nombre) === buscado);
  const elegidos = exactos.length > 0 ? exactos : documentos.filter((d) => textoPlano(d.nombre).includes(buscado));
  if (elegidos.length !== 1) {
    return { error: elegidos.length ? "Ese nombre coincide con varios documentos. Usa el nombre completo." : "Ningún documento del paquete se llama así.", nombres: (elegidos.length ? elegidos : documentos).map((d) => d.nombre) };
  }
  return elegidos[0];
}

/** Un cambio en las fuentes o en el certificado mientras se escribe no es una falla: Claude tiene que saber qué sigue. */
async function siVigente<T>(trabajo: () => Promise<T>) {
  try {
    return await trabajo();
  } catch (err) {
    if (err instanceof PaqueteDesactualizadoError || err instanceof CertificadoDesactualizadoError) return { error: err.message };
    throw err;
  }
}

async function preparar(proyectoId: string, indicaciones: string | null) {
  const [estado, proyecto, paquete, documentos] = await Promise.all([
    obtenerEstadoProyecto(proyectoId),
    obtenerProyectoCertificados(proyectoId),
    listarCertificados(proyectoId),
    expedienteConMetadatos(proyectoId),
  ]);
  if (!estado || !proyecto) return DESAPARECIO;
  const motivo =
    motivoProyectoCerrado(estado) ??
    (documentos.length === 0 ? "El expediente no tiene documentos: no hay de dónde armar los certificados." : null) ??
    // Reemplazar una propuesta vigente borra lo que el equipo confirmó: eso se hace en la carpeta.
    motivoParaNoPreparar({ modalidad: proyecto.modalidad, paquete, rehacer: false });
  if (motivo) return { error: motivo };
  await lanzarPropuestaCertificados({ proyectoId, indicaciones, rehacer: false });
  return {
    lanzado: true,
    sigue: "Hugo arma el anexo y la lista de documentos en unos minutos. Consulta en qué va con leerCertificados. Después una persona revisa la lista en la carpeta Certificados y la confirma con Redactar en Claude.",
    donde: CARPETA,
  };
}

/** Las tablas que Hugo prueba al leer. Sin libros salen las mismas descripciones y esquemas. */
const tablasDe = (...datos: Parameters<typeof herramientasTablas>) => herramientasTablas(...datos).herramientas;

async function tablasDelProyecto(proyectoId: string) {
  const insumos = await obtenerInsumosCertificados({ proyectoId });
  return insumos && tablasDe(lectorDeLibros(insumos.documentos), insumos.plan?.anexo ?? null, insumos.cobertura);
}

type Entrega = SalidaCertificado & { documento: string; version: string; tablas: (TablaDeDatos & { id: string })[]; reemplazar?: boolean; aceptarAvisos?: boolean };

async function entregar(proyectoId: string, usuarioId: string, { documento, version, tablas, reemplazar, aceptarAvisos, ...entrega }: Entrega) {
  const elegido = await elegirDocumento(proyectoId, documento);
  if ("error" in elegido) return elegido;
  const { fila, nombre } = elegido;
  const leida = parsearVersionCertificado(version);
  if (!leida) {
    return { error: "La versión no tiene el formato esperado. Usa el valor exacto que devolvió leerGuiaCertificado." };
  }
  const versionActualDoc = fila.documento?.versionId ?? null;
  if (fila.updatedAt.getTime() !== leida.visto.getTime() || versionActualDoc !== leida.versionDocumentoId) {
    return { error: `${nombre} o su Word en el expediente cambió desde que leíste la guía. Vuelve a leer leerGuiaCertificado antes de entregarlo.` };
  }
  if (!sinTerminar(fila) && !reemplazar) {
    return { error: `${nombre} ya tiene un Word. Pregunta a la persona si lo reemplaza y, si dice que sí, entrégalo con reemplazar en true. El anterior queda como versión.` };
  }
  const ids = new Set(tablas.map((t) => t.id));
  if (ids.size !== tablas.length) return { error: "Hay dos tablas con el mismo ID. Ponle uno distinto a cada una." };

  return siVigente(async () => {
    const definidas = Object.fromEntries(tablas.map(({ id, ...spec }) => [id, spec]));
    const r = await recibirDeClaude({
      proyectoId,
      id: fila.id,
      visto: leida.visto,
      versionDocumentoEsperada: leida.versionDocumentoId,
      autor: usuarioId,
      entrega,
      tablas: definidas,
      aceptarAvisos: aceptarAvisos ?? false,
    });
    if (!r.guardado) {
      return {
        guardado: false,
        errores: r.errores,
        ...(r.datos.length > 0 && { datosConfirmados: r.datos }),
        sigue: r.incompleto
          ? "El documento está incompleto y así no se guarda. Corrígelo y entrégalo completo otra vez."
          : "Corrige y entrega el documento completo otra vez. Si un aviso no se puede resolver con el expediente, cuéntaselo a la persona y entrega con aceptarAvisos en true: queda como pendiente del equipo.",
      };
    }
    return {
      guardado: true,
      archivo: r.archivo,
      pendientes: r.pendientes,
      ...(r.fuentesSinIdentificar.length > 0 && { fuentesSinIdentificar: r.fuentesSinIdentificar }),
      ...(r.sinAviso && { aviso: "El Word quedó guardado, pero no se pudo pedir la revisión automática. No lo entregues otra vez." }),
      donde: CARPETA,
    };
  });
}

/** Preparar el paquete de certificados y redactarlo en Claude. La lista de documentos la confirma una persona en la app. */
export function herramientasCertificadosMcp(): HerramientaMcp[] {
  const { verHojasExcel, armarTabla } = tablasDe(lectorDeLibros([]), null);
  const tabla = z.object({ id: z.string().trim().min(1).max(20).describe("El ID con que la citas en tablaDeDatos, p. ej. T1."), ...esquemaDe(armarTabla).omit({ ambitoDePrueba: true }).shape });
  const { certificado, pendientes, fuentes } = certificadoRedactadoSchema.shape;
  return [
    deProyecto(
      {
        nombre: "prepararCertificados",
        titulo: "Preparar el paquete de certificados",
        descripcion:
          "Pide a Hugo que prepare el paquete de certificados de la entidad y solicitudes de cotización: lee el expediente, arma el anexo y propone qué documentos van. Tarda unos minutos y gasta del modelo de Hugo. " +
          "Úsala solo cuando la persona pida hacer los certificados. Las cifras de todos los documentos salen de las sedes o activos del anexo: si el proyecto cubre solo una parte y el equipo no lo ha decidido, pregúntalo antes y ponlo en indicaciones. " +
          "No redacta ni reemplaza una propuesta vigente. Si el proyecto está en Ideación, avisa que aprobar la idea deja la propuesta desactualizada.",
        escribe: true,
        esquema: z.object({
          indicaciones: redactarCertificadosSchema.shape.indicaciones.describe("Lo que la persona escribió para los certificados (quién firma, el nombre oficial, qué sedes cubre el proyecto), con sus palabras. Manda sobre el expediente: no pongas cifras ni conclusiones tuyas."),
        }),
      },
      (proyectoId, { indicaciones }) => preparar(proyectoId, (indicaciones as string | undefined) || null),
    ),
    porTramos(deProyecto(
      {
        nombre: "leerGuiaCertificado",
        titulo: "Leer cómo se redacta un certificado",
        descripcion: "Todo lo que necesitas para redactar un documento del paquete confirmado: quién firma, qué exige la norma, qué numerales lleva, los datos confirmados, el anexo, los cruces y lo que pidió el equipo. Léela completa antes de escribir cada documento.",
        esquema: z.object(CAMPO_DOCUMENTO),
      },
      async (proyectoId, { documento }) => {
        const elegido = await elegirDocumento(proyectoId, documento as string);
        return "error" in elegido ? elegido : siVigente(() => guiaParaClaude({ proyectoId, id: elegido.fila.id }));
      },
    )),
    deProyecto(
      { nombre: "verHojasExcel", titulo: "Ver las hojas de un Excel", descripcion: verHojasExcel.description as string, esquema: esquemaDe(verHojasExcel) },
      async (proyectoId, entrada) => {
        const tablas = await tablasDelProyecto(proyectoId);
        return tablas ? correr(tablas.verHojasExcel, entrada) : DESAPARECIO;
      },
    ),
    deProyecto(
      {
        nombre: "armarTabla",
        titulo: "Probar una tabla de un certificado",
        descripcion:
          "Prueba una tabla de un certificado sobre las filas del anexo del proyecto (origen null) o de un libro del expediente: el código filtra, agrupa, cuenta, suma y agrega el total. Devuelve las filas, que son las cifras que debes usar en el texto. " +
          'No la guarda: manda la misma definición en `tablas` al entregar el documento. En los filtros, el valor "{ambito}" se cambia por el municipio del documento, y para probarlo se pasa ambitoDePrueba.',
        esquema: esquemaDe(armarTabla),
      },
      async (proyectoId, entrada) => {
        const tablas = await tablasDelProyecto(proyectoId);
        if (!tablas) return DESAPARECIO;
        // El ID lo pone Claude al entregar: el de aquí sería siempre T1.
        return { ...((await correr(tablas.armarTabla, entrada)) as object), id: undefined };
      },
    ),
    deProyecto(
      {
        nombre: "entregarCertificado",
        titulo: "Entregar un certificado al proyecto",
        descripcion:
          "Entrega un documento del paquete que redactaste aquí. El código arma sus tablas, revisa cifras, normas, códigos y datos confirmados, y genera el Word en la carpeta Certificados del proyecto. Si algo no cuadra, no lo guarda y devuelve los errores para que los corrijas. " +
          "Úsala solo cuando la persona pida redactar o entregar los certificados, después de leer leerGuiaCertificado. Entrega un documento por llamada.",
        escribe: true,
        esquema: z.object({
          ...CAMPO_DOCUMENTO,
          version: z.string().trim().min(1).max(120).describe("La versión exacta que devolvió leerGuiaCertificado (incluye el Word vigente). Si el certificado o su Word cambiaron, la entrega se rechaza."),
          certificado, pendientes, fuentes,
          tablas: z.array(tabla).max(30).describe("Las tablas que citas en tablaDeDatos, con la definición que probaste en armarTabla. Vacío si no citas ninguna."),
          reemplazar: z.boolean().optional().describe("true solo si la persona pidió reemplazar un documento que ya tiene Word."),
          aceptarAvisos: z.boolean().optional().describe("true solo si ya corregiste lo posible y la persona sabe qué avisos quedan."),
        }),
      },
      (proyectoId, entrada, usuarioId) => entregar(proyectoId, usuarioId, entrada as unknown as Entrega),
    ),
  ];
}
