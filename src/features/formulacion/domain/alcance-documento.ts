import type { ArbolDocumento, BloqueDocumento, DocumentoTecnico, ObservacionFormulacion, PerfilIdea, Proyecto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { municipiosDeMas, textoAlcanceConfirmado, totalesConfirmados, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { claveEncabezado } from "@/lib/libros";
import { bloqueEnTexto, documentoEnTexto } from "./documento-texto";

/** Una cobertura que el proyecto tuvo antes: más sedes o municipios de los que cubre hoy. */
export type CifraAnterior = { cifra: number; de: "sedes" | "municipios" };

const COBERTURA = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)\s+(sedes|municipios)(?!\p{L})/giu;

const coberturas = (texto: string): CifraAnterior[] =>
  [...texto.matchAll(COBERTURA)].map(([, n, de]) => ({ cifra: Number(n.replaceAll(".", "")), de: de.toLowerCase() as CifraAnterior["de"] }));

const enTexto = ({ cifra, de }: CifraAnterior) => `${cifra.toLocaleString("es-CO")} ${de}`;

/** Los textos del modelo que dicen qué cubre el proyecto. El código los copia tal cual al documento (ver `documentoConDatos`). */
const coberturaDelModelo = ({ identificacion: i }: ModeloMga) => [i.problema.enunciado, ...i.causas.map((c) => c.texto), ...i.efectos.map((e) => e.texto), i.objetivoGeneral, ...i.objetivosEspecificos.map((o) => o.texto)];

/**
 * Las coberturas viejas que todavía traen la ficha, la idea y el modelo MGA.
 * Se nombran al formulador y se buscan en lo que escribió. Solo donde esos
 * textos dicen qué cubre el proyecto y solo si superan las de hoy: una menor
 * puede ser parte del total, y un soporte puede contar todo el departamento.
 */
export function cifrasAnteriores(
  { proyecto, idea, modelo }: { proyecto: Pick<Proyecto, "nombre" | "descripcion">; idea: PerfilIdea | null; modelo: ModeloMga | null },
  alcance: AlcanceConfirmado,
): CifraAnterior[] {
  const textos = [
    proyecto.nombre,
    proyecto.descripcion ?? "",
    ...(idea ? [idea.nombre, idea.localizacion, idea.problema, idea.objetivoGeneral, ...idea.objetivosEspecificos] : []),
    ...(modelo ? coberturaDelModelo(modelo) : []),
  ];
  const hoy = { sedes: alcance.sedes, municipios: alcance.municipios.length };
  const viejas = textos.flatMap(coberturas).filter(({ cifra, de }) => hoy[de] > 0 && cifra > hoy[de]);
  return [...new Map(viejas.map((c) => [enTexto(c), c])).values()];
}

/** Lo demás que el código copia del modelo. No sirve para saber cuál era la cobertura vieja: un plan nacional nombra todos los municipios del país. */
const textosDelModelo = (m: ModeloMga) => [...coberturaDelModelo(m), ...m.identificacion.alineacion.map((a) => a.programa), ...m.preparacion.alternativas.map((a) => a.nombre)];

/** Las coberturas viejas que nombra un texto. */
const viejasEn = (texto: string, anteriores: readonly CifraAnterior[]) => {
  const buscadas = new Set(anteriores.map(enTexto));
  return [...new Set(coberturas(texto).map(enTexto))].filter((c) => buscadas.has(c));
};

const textosDelArbol = (a: ArbolDocumento) => [a.centro, ...[...a.causas, ...a.efectos].flatMap((r) => [r.texto, ...r.hijos])];

const noVan = (anteriores: readonly CifraAnterior[]) => (anteriores.length > 0 ? `Son de un alcance anterior y no van en ningún capítulo: ${anteriores.map(enTexto).join(", ")}.` : "");

/** El alcance para el formulador y el validador, que leen el mismo contexto. Va de último: los insumos de antes pueden traer uno viejo. */
export const textoAlcanceFormulacion = (a: AlcanceConfirmado, anteriores: readonly CifraAnterior[]) => `${textoAlcanceConfirmado(a)}

Es una decisión del equipo y dice qué cubre el proyecto:
- Manda sobre todo lo que leíste antes: el expediente, la ficha, la idea, la evaluación, el presupuesto, el modelo MGA y la versión anterior del documento. Las sedes, los municipios, los componentes y las cantidades del documento técnico son estos en todos los capítulos. Si un texto de esos trae otra cifra, escríbelo con la de aquí, también en el problema, las causas y los objetivos. Una diferencia con ellos no es una contradicción ni se observa. Del presupuesto siguen saliendo los valores y la duración.${anteriores.length > 0 ? `\n- ${noVan(anteriores)}` : ""}
- El documento lo lee por primera vez quien evalúa el proyecto. Cuenta lo que cubre hoy, sin decir que cambió ni compararlo con lo de antes, y sin escribir "alcance vigente" ni "alcance anterior". Lo que el equipo deba conciliar va en "vacios".
- El documento dice el total de sedes y el de cada componente, y el consolidado por municipio sale de aquí. Una tabla con estas cifras lleva como fuente "${DOCUMENTO_ALCANCE}", con ese nombre exacto, que existe y respalda sus datos.
- La población, los equipos existentes, los porcentajes y los totales de un soporte viejo pueden contar sedes que ya no están. Se usan solo si se pueden recalcular con las de hoy. Si no, van por confirmar, sin decir sobre cuántas sedes se levantaron.
- No describas como beneficiarios los municipios ni los componentes que salieron.
- Un componente de la idea o del presupuesto que aquí no aparece, ni como que salió, se conserva sin número de sedes y queda en los vacíos como por confirmar en el alcance.`;

/** Lo mismo en dos líneas, para repetirlo junto a la tarea: entre ella y el alcance no queda ningún insumo viejo. */
export const recordatorioAlcance = (a: AlcanceConfirmado, anteriores: readonly CifraAnterior[]) =>
  [
    "=== LO QUE CUBRE EL PROYECTO (mira cada cifra antes de entregar) ===",
    `${a.sedes > 0 ? `${enTexto({ cifra: a.sedes, de: "sedes" })} o activos en ` : ""}${enTexto({ cifra: a.municipios.length, de: "municipios" })}. ${a.componentes.map((c) => `${c.nombre}: ${c.sinCantidad > 0 || c.porConfirmar > 0 ? "por confirmar" : c.cantidad.toLocaleString("es-CO")} en ${c.activos.toLocaleString("es-CO")} sedes o activos`).join(". ")}.`,
    noVan(anteriores),
  ]
    .filter(Boolean)
    .join("\n");

const bloquesDe = (c: DocumentoTecnico["capitulos"][number]): BloqueDocumento[] => [...c.bloques, ...c.apartados.flatMap((a) => a.bloques)];

/** Si el texto escribe el número, con o sin separador de miles. */
const escribe = (texto: string, n: number) => new RegExp(`(?<![\\d.,])${n.toLocaleString("en-US").replaceAll(",", "[.,\\s]?")}(?!\\d|[.,]\\d)`).test(texto);

/** Los municipios que salieron y tienen fila propia en una tabla: el documento los sigue contando. */
function filasDeMas(documento: DocumentoTecnico, a: AlcanceConfirmado): { capitulo: string; municipio: string }[] {
  const salieron = new Map(a.municipiosQueSalieron.map((m) => [claveEncabezado(m), m]));
  return documento.capitulos.flatMap((c) => {
    const celdas = bloquesDe(c).flatMap((b) => (b.tipo === "tabla" ? b.filas.flat() : []));
    return [...new Set(celdas.flatMap((celda) => salieron.get(claveEncabezado(celda)) ?? []))].map((municipio) => ({ capitulo: c.id, municipio }));
  });
}

/** Lo que escribió el formulador antes de poner los datos, el modelo de donde el código saca los árboles y los objetivos, y las coberturas viejas. */
type Redactado = { redactado: DocumentoTecnico; modelo: ModeloMga | null; anteriores: readonly CifraAnterior[] };

/**
 * Las coberturas viejas que quedaron. Las de la prosa las corrige el
 * formulador. Las del modelo MGA las copia el código al documento, así que se
 * corrigen allá y no mandan a redactar otra vez, pero impiden aprobar.
 */
function coberturasViejas(redactado: DocumentoTecnico, modelo: ModeloMga | null, anteriores: readonly CifraAnterior[]): ObservacionFormulacion[] {
  const poblacion = modelo?.identificacion.poblacion;
  // La que confirmó una persona se respeta aunque la descripción sea de antes.
  const dePoblacion = poblacion && poblacion.objetivo.valor !== null && poblacion.objetivo.respaldo.tipo !== "confirmado" ? viejasEn(poblacion.descripcion, anteriores) : [];
  const delModelo = modelo ? viejasEn(textosDelModelo(modelo).join("\n"), anteriores) : [];
  return [
    ...redactado.capitulos.flatMap((c) => {
      // Los árboles son del planteamiento. Al volver a armar el modelo MGA, sus textos salen de estos.
      const arboles = c.id === "objetivos" ? [redactado.arbolProblemas, redactado.arbolObjetivos].flatMap((a) => (a ? textosDelArbol(a) : [])) : [];
      const viejas = viejasEn([...bloquesDe(c).map(bloqueEnTexto), ...arboles].join("\n"), anteriores);
      return viejas.length === 0
        ? []
        : [{ capitulo: c.id, severidad: "media" as const, detalle: `${arboles.length > 0 ? "El capítulo o los árboles hablan" : "El capítulo habla"} de ${viejas.join(" y ")}, que son de un alcance anterior.`, sugerencia: "Escribe esas frases con las cifras del alcance confirmado. Si el dato se levantó sobre las sedes de antes y no se puede recalcular, déjalo por confirmar sin decir cuántas eran." }];
    }),
    ...(delModelo.length > 0
      ? [{ capitulo: "objetivos", severidad: "alta" as const, detalle: `Modelo MGA: sus textos (problema, causas, objetivos, alineación o alternativas) dicen ${delModelo.join(" y ")}, que son de un alcance anterior, y el documento los copia.`, sugerencia: "En la carpeta MGA, vuelve a armar el modelo, que toma los árboles de este documento, o corrige esos textos. El documento recibe el cambio.", origen: "modelo" as const }]
      : []),
    ...(dePoblacion.length > 0
      ? [{ capitulo: "poblacion", severidad: "alta" as const, detalle: `Modelo MGA: la población objetivo (${poblacion!.objetivo.valor!.toLocaleString("es-CO")}) se contó sobre ${dePoblacion.join(" y ")}, que son de un alcance anterior.`, sugerencia: "Actualiza la idea con el alcance y vuelve a armar el modelo MGA, o confirma en el modelo la población de las sedes de hoy.", origen: "modelo" as const }]
      : []),
  ];
}

/**
 * Lo que el documento dice distinto del alcance confirmado. Lo revisa el
 * código sobre el documento ya resuelto: recibir el alcance no garantiza que
 * el modelo lo use. En la prosa se puede nombrar un municipio para contar que
 * salió: solo se observan los objetivos, el nombre y las filas de las tablas.
 * Una cobertura vieja sí se observa en la prosa, en cada capítulo que la trae.
 */
export function revisarAlcanceDocumento(
  documento: DocumentoTecnico,
  alcance: AlcanceConfirmado | null,
  { redactado, modelo, anteriores }: Redactado = { redactado: documento, modelo: null, anteriores: [] },
): ObservacionFormulacion[] {
  if (!alcance) return [];
  const objetivos = documento.capitulos.find((c) => c.id === "objetivos");
  const enObjetivos = municipiosDeMas([documento.nombreCorto, documento.arbolObjetivos?.centro ?? "", ...(objetivos ? bloquesDe(objetivos).map(bloqueEnTexto) : [])], alcance);
  const porCapitulo = Map.groupBy(filasDeMas(documento, alcance), (f) => f.capitulo);
  const texto = documentoEnTexto(documento);
  const faltan = totalesConfirmados(alcance).filter((t) => !escribe(texto, t.cifra));
  return [
    ...(enObjetivos.length > 0
      ? [{ capitulo: "objetivos", severidad: "media" as const, detalle: `El nombre o los objetivos mencionan municipios que salieron del alcance: ${enObjetivos.join(", ")}.`, sugerencia: "Quítalos de esos textos. Si salen del modelo MGA, corrígelos allá." }]
      : []),
    ...[...porCapitulo].map(([capitulo, filas]) => ({
      capitulo,
      severidad: "media" as const,
      detalle: `Una tabla cuenta municipios que salieron del alcance: ${filas.map((f) => f.municipio).join(", ")}.`,
      sugerencia: "Quita sus filas y vuelve a sumar los totales de la tabla.",
    })),
    ...coberturasViejas(redactado, modelo, anteriores),
    ...(faltan.length > 0
      ? [{ capitulo: "alternativa", severidad: "media" as const, detalle: `El documento no dice estos totales del alcance confirmado: ${faltan.map((t) => t.texto).join(", ")}.`, sugerencia: `Escríbelos en la alternativa con la fuente "${DOCUMENTO_ALCANCE}" y corrige las cifras que vengan de un alcance anterior.` }]
      : []),
  ];
}
