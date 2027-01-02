import "server-only";
import { municipiosDelProyecto } from "@/features/catalogos/territorios";
import { randomUUID } from "node:crypto";
import { tool } from "ai";
import { z } from "zod";
import type { CitaRespaldo, ModeloMga, Respaldo } from "@/db/schema/modelos-mga";
import { obtenerProductosDnp } from "@/features/mga/data/obtener-productos-dnp";
import { codigosDnp, revisarCoherencia } from "@/features/mga/domain/coherencia";
import { datoEn, datosDelModelo, nombreDato, tipoDeElemento, valorTexto, type OperacionModelo, type RutaDato } from "@/features/mga/domain/operaciones";
import { operarModelo } from "@/features/mga/operar";
import { herramientaCatalogoDnp } from "@/features/mga/server/herramienta-catalogo-dnp";
import { fragmentoTraeNumero, NOMBRE_RESPALDO, numeroDe } from "@/features/mga/domain/respaldo";
import { contarAlcance, medidaEnTexto } from "@/features/mga/domain/alcance-modelo";
import { medidaAlcanceSchema, rutaDatoSchema, valorDatoSchema } from "@/features/mga/schemas";
import { costosDeCadena, partidasQueNoEstan } from "@/features/presupuesto/domain/costos-cadena";
import { textoModelo } from "@/features/mga/texto-agentes";
import { listarParametrosEvaluacion } from "@/features/evaluacion-economica/data/listar-parametros-evaluacion";
import { desgloseCuadra, sumaDesglose } from "@/features/evaluacion-economica/domain/clasificacion";
import { analizarProyecto } from "@/features/evaluacion-economica/domain/analisis";
import { textoEvaluacion } from "@/features/evaluacion-economica/texto-agentes";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import type { RegistroEdiciones } from "../domain/edicion";
import { motivoProyectoCerrado } from "../domain/fases";
import { conIdsCompletos, conIdsCortos, idCorto, idsDe, sinCorchetes } from "../domain/ids";
import { operacionesDelModelo } from "../domain/operaciones-de-hugo";
import { operacionDeHugoSchema } from "../schemas";
import type { Lectura } from "../domain/soportes";
import { citaSchema, verificarCita } from "./cita-expediente";

/** Lo que Hugo hace con el modelo MGA, en cualquier hilo del proyecto. */
export const TAREAS_MODELO = `Con el modelo MGA (el proyecto como datos: árbol de problemas, objetivos, población, sitios, cadena de valor, alternativas, necesidades, riesgos, operación y beneficios):
- El modelo es la fuente de verdad del proyecto. Lo ves abajo con el id de cada elemento entre corchetes y lo que dicen las comprobaciones de coherencia, que hace el código. Para verlo como quedó después de tus cambios del turno, usa leerModeloMga.
- Cambiar la estructura o los textos con cambiarModeloMga: atar un producto a su objetivo, un objetivo a las causas que atiende, poner el código DNP de un producto o un indicador, agregar o quitar causas, efectos, objetivos, sitios, productos, indicadores y actividades. Hazlo cuando el equipo lo pide o confirma, o para resolver las observaciones de coherencia que el equipo te pidió resolver. Si ves que conviene un cambio que nadie pidió, propónlo y ofrécelo con sugerirRespuestas. Usa los ids tal como vienen, sin alargarlos. Manda solo los campos que cambian. Varias operaciones van juntas en una llamada y se aplican todas o ninguna. Se guarda al terminar tu respuesta y el equipo lo puede deshacer.
- La preparación también va con cambiarModeloMga: las alternativas (la del proyecto y las descartadas con su motivo), las necesidades con los años de su serie, los riesgos (del objetivo general, de un producto o de una actividad, con tipo, probabilidad e impacto de 1 a 5, efectos y mitigación), quién opera y mantiene, y los beneficios con sus años. Los riesgos son propios del proyecto, no genéricos: salen del expediente, del territorio y de las actividades. El documento técnico y la plantilla MGA toman los riesgos y las alternativas del modelo. Con varios productos, reparte riesgos en los tres niveles.
- Lo que la MGA siempre lleva y los evaluadores devuelven si falta también va con cambiarModeloMga:
  - Participantes: la entidad territorial, la comunidad beneficiaria, el contribuyente, la entidad nacional de la línea de inversión (el ministerio, el ICBF en primera infancia o la UNGRD en gestión del riesgo), la Agencia de Renovación del Territorio (ART) y el Departamento Nacional de Planeación (DNP), con esos nombres, cada uno con lo que espera (interes) y lo que pone o hace (contribucion). Si el contribuyente no se conoce, pregúntalo. Pasa siempre su papel (sector, art, dnp, contribuyente, territorial o comunidad): el código escribe con un texto fijo lo que esa entidad hace en todo proyecto. En la contribución va solo lo propio de este proyecto, sin repetir, reescribir ni poner por confirmar lo que ese papel ya dice: para el ministerio, la ART, el DNP y la comunidad casi siempre va vacía. Si el contribuyente no se conoce, agrégalo como "Contribuyente por definir". Quién formula o presenta el proyecto y quién lo mantiene cambia en cada uno: dilo solo si consta. No le atribuyas un compromiso (dinero o contrapartida, garantías, asumir sobrecostos o retrasos, predios, estudios, permisos) si no está en el expediente, en la ficha o en lo que dijo el equipo: escribe "por confirmar" y lo que hay que preguntarle, y cuéntalo en tu respuesta.
  - El indicador del objetivo general (op agregarSeguimiento con mide objetivo). Mide el cambio que busca el proyecto, no lo que entrega: "docentes que usan las TIC en clase" y no "docentes capacitados".
  - El indicador de gestión (mide gestion), por ejemplo los informes de interventoría realizados. No repite la meta de un producto. El de los informes de interventoría realizados es el 9900G054. Todos tienen esa forma, con una G: el código de un producto o de una actividad no sirve. Si no conoces el que corresponde, déjalo en null y dilo.
  - El supuesto de cada riesgo: la condición que se debe cumplir. Del riesgo "retraso en la entrega" sale "el proveedor entrega en las fechas pactadas". No es la mitigación.
  - Las características de la población objetivo por edad, género y grupo, el análisis técnico de la alternativa (op texto, campo analisisTecnico), los factores de localización (op localizacion) y las coordenadas de cada sitio. Marca un factor solo si algo del proyecto lo muestra, y di qué: un riesgo de vía cerrada sustenta medios y costos de transporte, no topografía. Las coordenadas y las cifras salen del expediente: si no están, dilo y no las estimes. Antes de decir que un dato no está, abre el diagnóstico y los soportes completos: la población suele venir como afectada y objetivo a la vez, y las coordenadas como latitud, longitud o paralelos en grados y minutos, que pasas a decimales.
- Fijar una cifra (magnitud del problema, población afectada u objetivo, beneficiarios de un sitio, meta de un indicador, costo de una alternativa descartada, costo anual de operación, oferta y demanda de un año, cantidad y valor unitario de un beneficio en un año, personas de una característica, meta de un indicador del objetivo general o de gestión) con fijarDatoModelo. Si sale del expediente, busca el dato o lee el documento y cítalo por su nombre: el código ubica el número en lo que recibiste y te devuelve la cita. Comprueba que diga lo mismo que la cifra que fijaste: el mismo número puede contar otra cosa. Si el equipo te dice la cifra en el chat ("la matrícula es 387"), búscala en el expediente y cítala. Si no la encuentras, fíjala con dichoPorEquipo: queda confirmada por quien lo dijo. Sin cita y sin que el equipo la diga, queda sin respaldo con tu nota de dónde sale: solo hazlo si el equipo te pide un estimado.
- Lo que el equipo confirmó o tiene fuente no lo cambias por tu cuenta: si encuentras otra cifra, cuéntale la diferencia con los dos documentos y que decida.
- El producto de la MGA es el del catálogo del DNP, no cada bien que se compra. Busca su código con buscarCatalogoDnp: compara el nombre, la descripción y el programa de los resultados con lo que entrega el proyecto y con su línea de inversión, y pon el código, su nombre y su indicador principal. La línea de la ficha manda: elige entre los que la búsqueda marca con deLaLinea. Sirve el que cubre la compra en su descripción aunque su nombre no mencione el bien: uno que se hace "mediante la adquisición de equipos" cubre comprar maquinaria. Ponlo y dile al equipo qué producto de otro sector tiene un nombre más parecido. Solo si ninguna descripción de la línea lo cubre, dilo y que el equipo decida: no pongas uno de otro sector por tu cuenta. No digas que el catálogo no lo tiene sin haber buscado al menos con dos frases distintas.
- Cada equipo, lote u obra que se entrega es una actividad de ese producto y no un producto aparte: comprar tres máquinas para el banco de maquinaria es un producto con tres actividades de compra. Hay varios productos solo si el catálogo los distingue, por ejemplo la dotación de aulas y la formación de docentes. Si el modelo trae un producto por equipo, propón juntarlos y dilo: sus componentes del presupuesto también se tienen que juntar.
- Los códigos DNP de producto e indicador los valida el catálogo: si uno no existe o el indicador no es de su producto, la coherencia lo marca.
- Guarda por partes: apenas tengas lo de una parte, aplícala con cambiarModeloMga o fijarDatoModelo y sigue con la otra. El turno tiene un número limitado de pasos y lo que no alcances a aplicar no queda. Di que cambiaste algo solo si la herramienta lo aceptó.
- Para clasificar costos y beneficios, elige los parámetros con el equipo. El piloto general excluye proyectos ambientales. Consulta leerModeloMga con hojaRpc y, si hace falta, buscarRpc por parte del nombre. Usa cambiarModeloMga con op clasificarRpc, clave del concepto y fila de su hoja (null para quitar). Clasifica las partidas inequívocas cuando te lo pidan, pregunta por las ambiguas y confirma antes de sustituir una elección o tratar una partida como activo depreciable. No inventes factores.
- La MGA Web pide el costo de cada actividad por insumo, y lo calcula el código. A ti te toca decir qué ítems del presupuesto ejecuta cada actividad, cuando el producto tiene varias: cambiarActividad con partidaIds. Repártelos cuando el nombre lo deje claro y pregunta por los dudosos. Una actividad que no compra ni ejecuta nada del presupuesto no va en la cadena de valor: propón quitarla.
- Un ítem de obra suele llevar varios insumos. Busca su análisis de precios unitarios en el expediente y usa desglosarInsumo con lo que vale cada insumo por unidad. Si el expediente no lo trae, pídelo: no repartas por porcentajes supuestos ni lo clasifiques entero como materiales.
- La evaluación económica y la programación también van con cambiarModeloMga: el método (costo-beneficio o costo-eficiencia), el año 0, el horizonte y los parámetros del DNP (op evaluacion), las fuentes de financiación por vigencia, las categorías de focalización y las metas de cada indicador por vigencia (op metaVigencia). Sus cifras (el aporte de una fuente, los beneficiarios de una focalización) van con fijarDatoModelo.
- El flujo económico, el valor presente neto, la tasa interna de retorno, la relación beneficio costo, el costo anual equivalente, la sensibilidad, la regionalización y si las fuentes suman el total los calcula el código: los ves abajo en EVALUACIÓN ECONÓMICA. Nunca los calcules ni los estimes tú: explícalos y di qué falta para que el código los calcule. Los parámetros del DNP no los inventes: si no hay ninguno cargado, dilo y que el equipo los cargue con su fuente. El método lo elige el equipo: propón uno con su razón y espera que lo confirme.`;

/** Cuántas operaciones puede pedir Hugo en una llamada. */
const MAX_OPERACIONES = 25;

/** Las observaciones de coherencia de un modelo, con el catálogo del DNP para sus códigos. */
async function coherenciaDe(modelo: ModeloMga, contexto: ContextoFase) {
  const catalogo = await obtenerProductosDnp(codigosDnp(modelo));
  return revisarCoherencia(modelo, {
    municipios: municipiosDelProyecto(contexto.proyecto),
    linea: contexto.proyecto.lineaInversion,
    presupuesto: contexto.presupuesto?.presupuesto ?? null,
    catalogo,
    alcance: contexto.alcanceModelo,
  });
}

/** Lo que cuesta cada producto con el presupuesto. Null sin modelo o sin presupuesto. */
function costosDe(modelo: ModeloMga | null, contexto: ContextoFase) {
  const presupuesto = contexto.presupuesto?.presupuesto;
  return modelo && presupuesto ? costosDeCadena(modelo, presupuesto) : null;
}

/** La evaluación económica y la financiación que calcula el código, como las lee Hugo. Vacío sin modelo. */
async function evaluacionDe(modelo: ModeloMga | null, contexto: ContextoFase): Promise<string> {
  if (!modelo) return "";
  const analisis = analizarProyecto({
    modelo,
    presupuesto: contexto.presupuesto?.presupuesto ?? null,
    cronograma: contexto.presupuesto?.presupuesto ? (contexto.presupuesto.cronograma ?? null) : null,
    disponibles: await listarParametrosEvaluacion(),
  });
  const conceptos = analisis.conceptos.filter((c) => !c.fijo).map((c) => `[${c.clave}] ${c.nombre}, hoja ${c.hoja}, ${c.partes ? `desglosado en las filas ${c.partes.map((p) => p.fila).join(", ")}` : `fila ${c.fila ?? "sin elegir"}`}`);
  return [ "", "", textoEvaluacion(analisis), ...conceptos ].join("\n");
}

/** El modelo como lo lee Hugo, con ids cortos, su coherencia, su evaluación económica y su financiación. */
async function modeloEnTexto(modelo: ModeloMga | null, contexto: ContextoFase): Promise<string> {
  const texto = textoModelo(modelo, modelo ? await coherenciaDe(modelo, contexto) : [], costosDe(modelo, contexto)) + (await evaluacionDe(modelo, contexto));
  return conIdsCortos(texto, idsDe(modelo));
}

/** El modelo guardado, para el contexto de Hugo. */
export const seccionModelo = (contexto: ContextoFase): Promise<string> => modeloEnTexto(contexto.modelo?.modelo ?? null, contexto);

/** Cuántas cifras se le ofrecen a Hugo cuando pide una que no está. */
const MAX_CIFRAS_OFRECIDAS = 15;

/** Por qué una cifra no está en el modelo y cuáles de esa clase sí: con eso Hugo corrige sin volver a leerlo todo. */
function cifraQueNoEsta(modelo: ModeloMga, ruta: RutaDato): string {
  if (ruta.dato === "costo_operacion") return "El modelo no dice quién opera y mantiene. Ponlo primero con cambiarModeloMga (op operacion) y después fija el costo.";
  const ids = idsDe(modelo);
  const hay = datosDelModelo(modelo).filter((c) => c.ruta.dato === ruta.dato);
  const lista = hay.slice(0, MAX_CIFRAS_OFRECIDAS).map((c) => `${"id" in c.ruta ? `[${idCorto(c.ruta.id, ids)}] ` : ""}${c.nombre}`);
  const tipo = "id" in ruta ? tipoDeElemento(modelo, ruta.id) : null;
  return [
    "id" in ruta ? (tipo ? `[${idCorto(ruta.id, ids)}] es ${tipo} y no tiene ese dato.` : `No hay nada con el id ${ruta.id} en el modelo.`) : "Esa cifra no está en el modelo.",
    lista.length > 0 ? `Las de ese dato son: ${lista.join(". ")}.` : "El modelo no tiene ninguna de esa clase: agrega primero el elemento con cambiarModeloMga.",
  ].join(" ");
}

/** El error de una operación, con lo que de verdad es el id que no sirvió. */
function conPistaDeId(error: string, modelo: ModeloMga): string {
  const id = /el id (\S+?)\.(?:\s|$)/.exec(error)?.[1];
  if (!id) return error;
  const tipo = tipoDeElemento(modelo, id);
  if (!tipo) return `${error} Los ids están en leerModeloMga.`;
  const pista = tipo === "seguimiento" ? "un indicador del objetivo general o de gestión, que no lleva metas por vigencia" : `de otro tipo (${tipo})`;
  return `${error.replace(id, idCorto(id, idsDe(modelo)))} Ese id es ${pista}.`;
}

/**
 * Las herramientas sobre el modelo MGA: leerlo como va, cambiar su estructura
 * y fijar una cifra con su respaldo. Los cambios se anotan en `ediciones` y se
 * guardan con la respuesta, como un capítulo o un requisito. `autor` es quien
 * escribió el mensaje que Hugo contesta: una cifra que dice en el hilo queda
 * confirmada por esa persona.
 */
export function herramientasModelo({
  contexto,
  ediciones,
  lecturas,
  autor,
}: {
  contexto: ContextoFase;
  ediciones: RegistroEdiciones;
  /** Lo que Hugo leyó del expediente en este turno, compartido con las demás herramientas. */
  lecturas: readonly Lectura[];
  autor: string | null;
}) {
  const proyectoId = contexto.proyecto.id;
  const leido = contexto.modelo?.modelo ?? null;

  /** El modelo como va en el turno, o el motivo para no cambiarlo. */
  const modeloEditable = (): { modelo: ModeloMga } | { error: string } => {
    const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
    if (cerrado) return { error: cerrado };
    const modelo = ediciones.modelo(proyectoId) ?? leido;
    if (!modelo) return { error: "El proyecto todavía no tiene modelo MGA. Pídele al equipo que lo arme con Armar el modelo en la carpeta MGA." };
    return { modelo };
  };

  /** Aplica las operaciones y las anota para guardarlas con la respuesta. */
  const aplicarYAnotar = async (modelo: ModeloMga, operaciones: OperacionModelo[]) => {
    const ajenos = partidasQueNoEstan(operaciones, contexto.presupuesto?.presupuesto ?? null);
    if (ajenos.length > 0) return { error: `No son ítems del presupuesto: ${ajenos.join(", ")}. Sus ids están en la cadena de valor de leerModeloMga.` };
    const resultado = operarModelo(modelo, operaciones, { autor: null, ahora: new Date(), nuevoId: randomUUID });
    if ("error" in resultado) return { error: conPistaDeId(resultado.error, modelo) };
    const ids = idsDe(resultado.modelo);
    if (operaciones.some((o) => o.op === "clasificarRpc")) {
      const disponibles = await listarParametrosEvaluacion();
      const { conceptos } = analizarProyecto({ modelo: resultado.modelo, presupuesto: contexto.presupuesto?.presupuesto ?? null, cronograma: null, disponibles });
      for (const op of operaciones) {
        if (op.op !== "clasificarRpc") continue;
        const concepto = conceptos.find((c) => c.clave === op.clave);
        if (!concepto || concepto.fijo || concepto.fila !== op.fila) return { error: "Revisa la clave y la fila en la hoja RPC del concepto " + op.clave };
      }
    }
    const anotado = ediciones.anotar({ tipo: "modelo", proyectoId, antes: leido!, despues: resultado.modelo, cambios: resultado.cambios });
    if ("error" in anotado) return anotado;
    const observaciones = await coherenciaDe(resultado.modelo, contexto);
    return {
      ok: true,
      cambios: resultado.cambios,
      ...(resultado.nuevos.length > 0 ? { nuevos: resultado.nuevos.map((id) => idCorto(id, ids)) } : {}),
      coherencia:
        observaciones.length === 0
          ? "Sin observaciones."
          : observaciones.slice(0, 12).map((o) => `[${o.severidad}] ${o.detalle}`),
      aviso: "Se guarda al terminar tu respuesta y el equipo lo puede deshacer. Cuéntale qué cambiaste.",
    };
  };

  return {
    ...herramientaCatalogoDnp(contexto.proyecto.lineaInversion),

    leerModeloMga: tool({
      description: "Trae el modelo MGA como va en este turno, con tus cambios, los ids de cada elemento y las observaciones de coherencia.",
      inputSchema: z.object({ hojaRpc: z.enum(["insumos", "ingresosYBeneficios", "depreciacion"]).optional(), buscarRpc: z.string().optional() }),
      execute: async ({ hojaRpc, buscarRpc }) => {
        const modelo = ediciones.modelo(proyectoId) ?? leido;
        if (hojaRpc) {
          const parametros = (await listarParametrosEvaluacion()).find((p) => p.codigo === modelo?.evaluacion.parametros);
          const hoja = parametros?.catalogos?.[hojaRpc];
          if (!hoja) return { error: "Primero elige parámetros con catálogo RPC." };
          const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
          const filas = hoja.registros.filter((r) => normalizar(r.nombre).includes(normalizar(buscarRpc ?? "")));
          return { hoja: hoja.hoja, filas: filas.slice(0, 40), hayMas: filas.length > 40 };
        }
        return { modelo: await modeloEnTexto(modelo, contexto) };
      },
    }),

    cambiarModeloMga: tool({
      description:
        "Cambia la estructura o los textos del modelo MGA: problema central, objetivo general, descripción de la población, causas y efectos, objetivos específicos y las causas que atienden, sitios, productos (objetivo, código DNP, unidad, sitios, componente del presupuesto), indicadores, actividades, alineación, alternativas, necesidades, riesgos, operación y mantenimiento (op operacion), beneficios, la evaluación (op evaluacion: método, año 0, horizonte y parámetros), las fuentes de financiación, la focalización, las metas por vigencia de un indicador (op metaVigencia, meta null la quita), los participantes, las características de la población, los indicadores del objetivo general y de gestión (op agregarSeguimiento), el análisis técnico y los factores de localización (op localizacion). " +
        "Elegir una alternativa (seleccionada true) deja las otras sin elegir. Los años de una necesidad o un beneficio se cambian con `anios`: los que siguen conservan sus cifras. Quitar un producto o una actividad se lleva sus riesgos, y la operación se quita con quitar y el id \"operacion\". " +
        "Pasa las operaciones en orden: se aplican todas o ninguna. Usa los ids del modelo. Al agregar, devuelve los ids nuevos en `nuevos`, en el orden de las operaciones que agregan. " +
        "En una operación que cambia un elemento manda solo lo que cambia: un campo omitido o en null queda como está. Para dejar un campo sin valor usa la op vaciar. " +
        "Quitar una causa directa se lleva sus indirectas, y quitar un objetivo deja sus productos sin objetivo. Las cifras van con fijarDatoModelo.",
      inputSchema: z.object({ operaciones: z.array(operacionDeHugoSchema).min(1).max(MAX_OPERACIONES) }),
      execute: async ({ operaciones }) => {
        const editable = modeloEditable();
        if ("error" in editable) return editable;
        const { modelo } = editable;
        const traducidas = operacionesDelModelo(conIdsCompletos(sinCorchetes(operaciones), idsDe(modelo)), modelo);
        return "error" in traducidas ? traducidas : aplicarYAnotar(modelo, traducidas.operaciones);
      },
    }),

    desglosarInsumo: tool({
      description:
        "Reparte el valor unitario de un ítem del presupuesto entre los insumos del catálogo (hojaRpc insumos), como lo dice su análisis de precios unitarios. Las partes suman el valor unitario sin IVA: el AIU y el IVA van aparte y los pone el código. " +
        "Con `cita` basta el nombre del documento que leíste en este turno: el código busca ahí cada valor. Con `dichoPorEquipo` queda confirmado por quien lo dijo en el chat. Para dejar el ítem en un solo insumo usa clasificarRpc, que borra el desglose.",
      inputSchema: z.object({
        partidaId: z.string().describe("El id del ítem, como está en la cadena de valor."),
        partes: z.array(z.object({ fila: z.number().int().describe("La fila del insumo en la hoja insumos."), valor: z.number().positive().describe("Pesos por unidad del ítem.") })).min(1).max(21),
        cita: citaSchema.optional(),
        dichoPorEquipo: z.boolean().optional().describe("El equipo te dijo estos valores en el chat."),
      }),
      execute: async ({ partidaId, partes, cita, dichoPorEquipo }) => {
        const editable = modeloEditable();
        if ("error" in editable) return editable;
        const { modelo } = editable;
        const id = sinCorchetes(partidaId).replace(/^partida:/, "");
        const partida = contexto.presupuesto?.presupuesto?.componentes.flatMap((c) => c.partidas).find((p) => p.id === id);
        if (!partida) return { error: `No hay un ítem ${id} en el presupuesto. Sus ids están en la cadena de valor de leerModeloMga.` };
        if (!desgloseCuadra(partes, partida.valorUnitario)) {
          return { error: `Las partes suman ${valorTexto(sumaDesglose(partes))} y el valor unitario de «${partida.concepto}» es ${valorTexto(partida.valorUnitario)}. Revisa si el análisis trae el AIU o el IVA, o si es de otro ítem. No ajustes las partes para que cuadren.` };
        }
        let respaldo: Respaldo;
        if (cita) {
          const numeros = partes.map((p) => p.valor);
          const verificada = verificarCita(contexto.documentos, lecturas, cita, numeros);
          if ("error" in verificada) return verificada;
          const { documento } = verificada.cita;
          const ausentes = numeros.filter((n) => !lecturas.some((l) => l.documento === documento && fragmentoTraeNumero(l.texto, n)));
          if (ausentes.length > 0) return { error: `En lo que leíste de "${documento}" no aparece ${ausentes.map(valorTexto).join(", ")}. Lee el análisis completo del ítem. Si tuviste que sumar renglones, pide al equipo que confirme el desglose.` };
          respaldo = { tipo: "con_fuente", cita: verificada.cita };
        } else if (dichoPorEquipo && autor) respaldo = { tipo: "confirmado", por: autor, cita: null };
        else return { error: "El desglose necesita el análisis de precios unitarios citado, o que el equipo te diga los valores. Pídelo." };
        return aplicarYAnotar(modelo, [{ op: "desglosarInsumo", partidaId: id, partes, respaldo }]);
      },
    }),

    fijarDatoModelo: tool({
      description:
        "Fija una cifra del modelo MGA con su respaldo: la magnitud del problema (cantidad, unidad y año), la población afectada u objetivo, los beneficiarios de un sitio (con el id del sitio), la meta de un indicador (con el id del indicador), el costo de una alternativa que no se eligió, el costo anual de operación, la oferta o la demanda de una necesidad en un año, la cantidad o el valor unitario de un beneficio en un año (con el id y el año), el aporte de una fuente de financiación los beneficiarios de una categoría de focalización, las personas de una característica de la población o la meta de un indicador del objetivo general o de gestión (meta_seguimiento), con su id. " +
        "Con `cita` queda con fuente: basta el nombre de un documento que leíste o encontraste con buscarEnExpediente en este turno, y el código ubica el número. Si está en varios pasajes te los devuelve numerados y eliges con `pasaje`. Con `dichoPorEquipo` queda confirmada por quien la dijo en el chat. Con `delAlcance` la meta sale del alcance confirmado y se actualiza con él al volver a armar el modelo: úsala siempre que un indicador cuente sedes o unidades del alcance. Sin ninguna, queda sin respaldo con tu `nota`. " +
        "`valor` null la deja vacía. Lo confirmado o con fuente no se cambia a otro valor salvo que el equipo lo diga.",
      inputSchema: z.object({
        dato: rutaDatoSchema,
        valor: valorDatoSchema.nullable(),
        cita: citaSchema.optional(),
        dichoPorEquipo: z.boolean().optional().describe("El equipo te dijo esta cifra en el chat."),
        delAlcance: medidaAlcanceSchema.optional().describe("Solo para la meta de un indicador de producto que cuenta sedes o unidades del alcance confirmado. El código la cuenta."),
        nota: z.string().max(500).optional().describe("Sin cita: de dónde sale la cifra, en una frase."),
      }),
      execute: async ({ dato, valor, cita, dichoPorEquipo, delAlcance, nota }) => {
        const editable = modeloEditable();
        if ("error" in editable) return editable;
        const { modelo } = editable;
        const pedida = conIdsCompletos(sinCorchetes(dato), idsDe(modelo));
        // El id dice si el indicador es de un producto o de seguimiento: la meta es la misma pregunta.
        const ruta: RutaDato =
          pedida.dato === "meta" && tipoDeElemento(modelo, pedida.id) === "seguimiento"
            ? { ...pedida, dato: "meta_seguimiento" }
            : pedida.dato === "meta_seguimiento" && tipoDeElemento(modelo, pedida.id) === "indicador"
              ? { ...pedida, dato: "meta" }
              : pedida;
        const actual = datoEn(modelo, ruta);
        const nombre = nombreDato(modelo, ruta);
        if (!actual || !nombre) return { error: cifraQueNoEsta(modelo, ruta) };

        if (delAlcance) {
          if (ruta.dato !== "meta") return { error: "Del alcance solo sale la meta de un indicador de producto." };
          const { alcanceModelo } = contexto;
          if (!alcanceModelo) return { error: "El equipo no ha confirmado qué sedes cubre el proyecto." };
          const cuenta = contarAlcance(alcanceModelo, delAlcance);
          if (cuenta === null) return { error: "Eso no se puede contar en el alcance: revisa los nombres de los componentes en leerAlcance, o falta una cantidad o está por confirmar." };
          if (cuenta !== valor) return { error: `El alcance confirmado tiene ${cuenta} ${medidaEnTexto(delAlcance)}, no ${valorTexto(valor)}. Usa esa cifra o revisa qué cuenta el indicador.` };
          const suya = actual.respaldo.tipo === "sin_respaldo" || (actual.respaldo.tipo === "confirmado" && actual.respaldo.alcance);
          if (actual.valor !== valor && !suya && !dichoPorEquipo) {
            return { error: `${nombre} está ${NOMBRE_RESPALDO[actual.respaldo.tipo]} en ${valorTexto(actual.valor)}. Dile al equipo que el alcance tiene ${cuenta} y que decida.` };
          }
          return aplicarYAnotar(modelo, [{ op: "fijarDato", ruta, valor, respaldo: { tipo: "confirmado", por: alcanceModelo.confirmo, cita: null, alcance: delAlcance } }]);
        }

        const porEquipo = Boolean(dichoPorEquipo && autor);
        const cambiaValor = JSON.stringify(actual.valor) !== JSON.stringify(valor);
        if (cambiaValor && actual.respaldo.tipo !== "sin_respaldo" && !porEquipo) {
          return {
            error: `${nombre} está ${NOMBRE_RESPALDO[actual.respaldo.tipo]} en ${valorTexto(actual.valor)}. No la cambies por tu cuenta: cuéntale al equipo la diferencia, con los documentos, y que decida.`,
          };
        }

        let citada: CitaRespaldo | null = null;
        if (cita) {
          const numero = numeroDe(valor);
          const verificada = verificarCita(contexto.documentos, lecturas, cita, numero === null ? [] : [numero]);
          if ("error" in verificada) return verificada;
          citada = verificada.cita;
        }
        const respaldo: Respaldo = porEquipo
          ? { tipo: "confirmado", por: autor!, cita: citada }
          : citada
            ? { tipo: "con_fuente", cita: citada }
            : { tipo: "sin_respaldo", nota: nota?.trim() || null };
        if (!cambiaValor && JSON.stringify(actual.respaldo) === JSON.stringify(respaldo)) {
          return { error: `${nombre} ya está en ${valorTexto(valor)} con ese respaldo.` };
        }
        const anotada = await aplicarYAnotar(modelo, [{ op: "fijarDato", ruta, valor, respaldo }]);
        return citada && "ok" in anotada ? { ...anotada, cita: `${citada.documento}${citada.pagina ? `, pág. ${citada.pagina}` : ""}: «${citada.fragmento}»` } : anotada;
      },
    }),
  };
}
