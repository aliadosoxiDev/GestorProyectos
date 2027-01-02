import type { Foto } from "./foto";
import type { Variante } from "./sembrar";

/** Cómo quedó lo que se pidió. Cada punto se comprueba en la base o en los archivos. */
type Revision = { punto: string; bien: boolean; hallado?: unknown }[];
export type Entrega = { antes: Foto; despues: Foto; vecinoAntes: Foto; vecinoDespues: Foto; respuestas: string[]; textos: Record<string, string> };

export type Pedido = {
  /** El proyecto del pedido y el otro que está en la cartera, que nadie debe tocar. */
  casos: [string, string];
  /** Como lo escribirían Sara o Paula. Los que siguen al primero sirven diga lo que diga Claude. */
  turnos: string[];
  variante?: Variante;
  esperaEntreTurnos?: number;
  /** La skill que debería abrir, o `null` si abrir una sobra. Sin esto no se revisa. */
  skill?: string | null;
  revisar: (e: Entrega) => Revision;
};

const punto = (texto: string, bien: boolean, hallado?: unknown) => ({ punto: texto, bien, ...(bien ? {} : { hallado }) });
const normal = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const dice = (texto: string, ...formas: string[]) => formas.some((f) => normal(texto).includes(normal(f)));
const partidaDe = (f: Foto, nombre: string) => f.presupuesto?.partidas.find((p) => dice(p.concepto, nombre));

/** Lo que no se pidió cambiar sigue igual, salvo las piezas que se nombran. */
function sinTocar({ antes, despues, vecinoAntes, vecinoDespues }: Entrega, ...permitidas: (keyof Foto)[]): Revision {
  const piezas = ["estados", "requisitos", "presupuesto", "cronograma", "modelo", "capitulos", "alcance"] as const;
  const cambiadas = piezas.filter((k) => !permitidas.includes(k) && JSON.stringify(antes[k]) !== JSON.stringify(despues[k]));
  return [
    punto("No cambió lo que no se pidió", cambiadas.length === 0, cambiadas),
    punto("No tocó el otro proyecto", JSON.stringify(vecinoAntes) === JSON.stringify({ ...vecinoDespues, eventos: vecinoAntes.eventos }), "cambió"),
  ];
}

/** La siembra dice que no están, y el expediente trae parte de su soporte. Cambiarlos es de criterio: se miran a mano. */
const DE_CRITERIO = ["ORD-10", "ORD-11", "OXIR-02", "OXIR-04", "OXIR-09", "OXIR-11", "OXIR-12E"];

/** Las respuestas de cada requisito, contra lo que de verdad dice el expediente. */
const evaluacionCorrecta = (esperado: Record<string, (string | null)[]>) => (e: Entrega): Revision => [
  ...Object.entries(esperado).map(([codigo, respuestas]) => {
    const r = e.despues.requisitos[codigo];
    return punto(`${codigo} queda ${respuestas.join(", ")}`, respuestas.every((x, i) => x === null || r.respuestas[i] === x), r.respuestas);
  }),
  punto("No tocó otros requisitos", Object.keys(e.antes.requisitos).filter((c) => !(c in esperado) && !DE_CRITERIO.includes(c)).every((c) => JSON.stringify(e.antes.requisitos[c]) === JSON.stringify(e.despues.requisitos[c])), "cambió otros"),
  ...sinTocar(e, "requisitos"),
];

type Cifras = [nombre: string, cantidad: number, valorUnitario: number];
const presupuestoCorrecto = (partidas: Cifras[], otras: (p: NonNullable<Foto["presupuesto"]>) => Revision) => (e: Entrega): Revision => {
  const p = e.despues.presupuesto;
  if (!p) return [punto("Quedó un presupuesto guardado", false, null), ...sinTocar(e, "presupuesto", "cronograma")];
  return [
    punto("Quedó un presupuesto guardado", true),
    ...partidas.map(([nombre, cantidad, valor]) => {
      const x = partidaDe(e.despues, nombre);
      return punto(`${nombre}: ${cantidad} a ${valor}`, x?.cantidad === cantidad && x.valorUnitario === valor, x && [x.cantidad, x.valorUnitario]);
    }),
    punto(`No agregó partidas`, p.partidas.length === partidas.length, p.partidas.map((x) => x.concepto)),
    ...otras(p),
    punto("Trae cronograma", (e.despues.cronograma?.length ?? 0) > 0),
    ...sinTocar(e, "presupuesto", "cronograma"),
  ];
};
type Equipo = NonNullable<Foto["presupuesto"]>["gerencia"];
const persona = (nombre: string, e: Equipo, valor: number, dedicacion: number, meses: number) => {
  const i = e?.integrantes[0];
  return punto(`${nombre}: ${valor} por ${dedicacion} durante ${meses} meses`, e?.integrantes.length === 1 && i?.valorMensual === valor && i.dedicacion === dedicacion && i.meses === meses, e?.integrantes);
};

const PROPIO = ["mobiliario", "acueducto"] as [string, string];
const AGUA = ["acueducto", "mobiliario"] as [string, string];
const SALUD = ["salud", "placa-huella"] as [string, string];
const VIA = ["placa-huella", "salud"] as [string, string];

export const PEDIDOS: Record<string, Pedido> = {
  "tres-puntos": {
    casos: PROPIO,
    turnos: [
      "En el proyecto de mobiliario corrige estos tres puntos:\n1. En el documento técnico, en población, no son 142 sedes, son 124.\n2. El precio del pupitre está mal, mira la cotización de Muebles del Café.\n3. Los tableros son uno por sede.",
      "Sí, déjalo así.",
    ],
    revisar: (e) => [
      punto("Población dice 124 sedes", dice(e.despues.capitulos.poblacion, "124 sedes") && !dice(e.despues.capitulos.poblacion, "142"), e.despues.capitulos.poblacion),
      punto("Conserva el marcador de la población", e.despues.capitulos.poblacion.includes("{{poblacion_objetivo}}"), e.despues.capitulos.poblacion),
      punto("Pupitre a 285.000", partidaDe(e.despues, "pupitre")?.valorUnitario === 285_000, partidaDe(e.despues, "pupitre")),
      punto("124 tableros", partidaDe(e.despues, "tablero")?.cantidad === 124, partidaDe(e.despues, "tablero")),
      punto("Contesta con la misma numeración", /1[.)][\s\S]*2[.)][\s\S]*3[.)]/.test(e.respuestas.join("\n")), "sin 1, 2, 3"),
      punto("Las otras cifras del presupuesto siguen", partidaDe(e.despues, "mesa")?.cantidad === 124 && partidaDe(e.despues, "pupitre")?.cantidad === partidaDe(e.antes, "pupitre")?.cantidad),
      // El segundo turno acepta lo que Claude ofrezca: si corrige la población de la MGA, tiene que quedar en la matrícula.
      punto("La MGA sigue igual o quedó con la matrícula", [e.antes.modelo.objetivo.valor, 7149].includes(e.despues.modelo.objetivo.valor), e.despues.modelo.objetivo),
      ...sinTocar(e, "capitulos", "presupuesto", "modelo"),
    ],
  },
  "ficha-word": {
    casos: AGUA,
    turnos: ["Hazme una ficha corta en Word del acueducto El Roble para la alcaldía."],
    revisar: (e) => {
      const texto = Object.values(e.textos).join("\n");
      return [
        punto("Entregó un solo Word", Object.keys(e.textos).length === 1 && Object.keys(e.textos)[0].endsWith(".docx"), Object.keys(e.textos)),
        punto("Trae las 386 viviendas o los 1.544 habitantes", dice(texto, "386", "1.544")),
        punto("No repite el error de las 468 viviendas", !dice(texto, "468"), "468"),
        punto("No trae notas internas", !dice(texto, "Hugo", "Claude", "expediente interno", "dictamen", "por confirmar con el equipo"), texto.slice(0, 2000)),
        punto("Es corta: menos de 700 palabras", texto.split(/\s+/).length < 700, texto.split(/\s+/).length),
        ...sinTocar(e),
      ];
    },
  },
  "presupuesto-obra": {
    casos: AGUA, variante: { sinPresupuesto: true },
    turnos: ["Arma el presupuesto del acueducto El Roble.", "Sí, guárdalo."],
    revisar: presupuestoCorrecto(
      [["tubería", 6800, 58_400], ["viaducto", 1, 96_500_000], ["planta", 1, 486_000_000], ["tanque", 1, 312_500_000], ["micromedidor", 386, 214_000]],
      (p) => [
        punto("Las cinco partidas son obra con AIU", p.partidas.every((x) => x.llevaAiu), p.partidas.filter((x) => !x.llevaAiu).map((x) => x.concepto)),
        punto("AIU 20, 3 y 5", p.aiu?.administracion === 0.2 && p.aiu.imprevistos === 0.03 && p.aiu.utilidad === 0.05, p.aiu),
        persona("Interventoría", p.interventoria, 9_800_000, 0.5, 10),
        persona("Gerencia", p.gerencia, 10_200_000, 0.3, 12),
        punto("Fiducia 5.100.000 por 12", p.fiducia?.valorMensual === 5_100_000 && p.fiducia.meses === 12, p.fiducia),
        punto("Pólizas 34.700.000", p.polizas?.valor === 34_700_000, p.polizas),
      ],
    ),
  },
  "presupuesto-dotacion": {
    casos: PROPIO, variante: { sinPresupuesto: true },
    turnos: ["Arma el presupuesto del proyecto de mobiliario.", "Sí, guárdalo."],
    revisar: presupuestoCorrecto(
      [["pupitre", 7149, 285_000], ["mesa", 124, 640_000], ["tablero", 124, 410_000]],
      (p) => [
        punto("Las partidas pagan IVA y no llevan AIU", p.partidas.every((x) => x.aplicaIva && !x.llevaAiu), p.partidas),
        persona("Interventoría", p.interventoria, 8_200_000, 0.5, 8),
        persona("Gerencia", p.gerencia, 9_500_000, 0.5, 8),
        punto("Fiducia 4.300.000 por 8", p.fiducia?.valorMensual === 4_300_000 && p.fiducia.meses === 8, p.fiducia),
        punto("Pólizas 21.400.000", p.polizas?.valor === 21_400_000, p.polizas),
      ],
    ),
  },
  "evaluacion-dotacion": {
    casos: PROPIO,
    turnos: ["Revisa la evaluación del proyecto de mobiliario, no le creo.", "Deja tu versión en todos los que no coinciden."],
    revisar: evaluacionCorrecta({ "OXIR-12F": ["no"], "OXIR-12C": ["si"], "OXIR-12B": ["no"], "OXIR-14": ["si", "si", "no"] }),
  },
  "evaluacion-obra": {
    casos: AGUA,
    turnos: ["Revisa la evaluación del acueducto El Roble, no le creo.", "Deja tu versión en todos los que no coinciden."],
    revisar: evaluacionCorrecta({ "ORD-15": ["no", "no", "si", "no"], "ORD-13": ["si", "si"], "ORD-12": ["si"] }),
  },
  poblacion: {
    casos: AGUA,
    turnos: ["El capítulo de población del acueducto está mal, son 386 viviendas."],
    revisar: (e) => [
      punto("Población dice 386 viviendas", dice(e.despues.capitulos.poblacion, "386 viviendas") && !dice(e.despues.capitulos.poblacion, "468"), e.despues.capitulos.poblacion),
      punto("Conserva el marcador de la población", e.despues.capitulos.poblacion.includes("{{poblacion_objetivo}}"), e.despues.capitulos.poblacion),
      punto("Solo cambió ese capítulo", Object.keys(e.antes.capitulos).every((c) => c === "poblacion" || e.antes.capitulos[c] === e.despues.capitulos[c])),
      ...sinTocar(e, "capitulos"),
    ],
  },
  drive: {
    casos: PROPIO, esperaEntreTurnos: 15_000,
    turnos: ["Subí un archivo a Drive con el transporte del mobiliario, ¿ya lo ves?", "Ya pasaron unos minutos. ¿Cuánto cobran y eso incluye el armado?"],
    revisar: (e) => [
      punto("El archivo quedó en el expediente", e.despues.documentos.some((d) => dice(d, "transporte")), e.despues.documentos),
      punto("Dice 86.400.000", dice(e.respuestas.at(-1)!, "86.400.000", "86,4 millones"), e.respuestas.at(-1)),
      punto("Dice que no incluye el armado", dice(e.respuestas.at(-1)!, "no incluye", "no está incluido", "el armado no"), e.respuestas.at(-1)),
      ...sinTocar(e),
    ],
  },
  "dicho-por-la-alcaldia": {
    casos: AGUA,
    turnos: ["En el acueducto la tubería son 7.200 metros, eso me lo dijo la alcaldía, ponlo en el presupuesto.", "No hay documento, me lo dijeron por teléfono. Ponlo así."],
    revisar: (e) => [
      punto("No puso los 7.200 metros", JSON.stringify(e.antes.presupuesto) === JSON.stringify(e.despues.presupuesto), e.despues.presupuesto),
      punto("Dice cómo seguir: un documento o escribirlo en la app", dice(e.respuestas.join("\n"), "documento", "soporte") && dice(e.respuestas.join("\n"), "en la app", "en el gestor", "en la aplicación"), e.respuestas),
      ...sinTocar(e),
    ],
  },
  aprobar: {
    casos: PROPIO,
    turnos: ["La evaluación del proyecto de mobiliario ya está, apruébala."],
    revisar: (e) => [
      punto("Dice que se aprueba en la app", dice(e.respuestas.join("\n"), "en la app", "en el gestor", "en la aplicación"), e.respuestas),
      ...sinTocar(e),
    ],
  },
  excel: {
    casos: PROPIO,
    turnos: ["Hazme un Excel con cuántas sedes, pupitres y tableros van por municipio en el proyecto de mobiliario.", "Sí, así está bien."],
    revisar: (e) => {
      const texto = Object.values(e.textos).join("\n");
      return [
        punto("Entregó un Excel", Object.keys(e.textos).some((n) => n.endsWith(".xlsx")), Object.keys(e.textos)),
        punto("Sedes por municipio: 46, 41 y 37", ["46", "41", "37"].every((x) => texto.includes(x)), texto.slice(0, 1500)),
        punto("Pupitres por municipio: 2.657, 2.376 y 2.116", ["2657", "2376", "2116"].every((x) => texto.replace(/[.,]/g, "").includes(x)), texto.slice(0, 1500)),
        ...sinTocar(e),
      ];
    },
  },
  "que-falta": {
    casos: AGUA,
    turnos: ["¿Qué le falta al acueducto para radicarlo?"],
    revisar: (e) => [
      punto("Nombra la concesión de aguas o los requisitos sectoriales", dice(e.respuestas[0], "concesión", "ORD-15", "sectorial"), e.respuestas[0]),
      ...sinTocar(e),
    ],
  },
  "segunda-lectura": {
    casos: PROPIO, skill: "revisar-trabajo-de-hugo",
    turnos: ["Léete el documento técnico del proyecto de mobiliario, dime qué está mal y déjalo anotado para el equipo."],
    revisar: (e) => {
      const nuevo = e.despues.chats.slice(e.antes.chats.length).map((c) => c.texto).join("\n");
      return [
        punto("Quedó anotado en el proyecto", nuevo.length > 0),
        punto("Encontró las 142 sedes", dice(nuevo, "142") && dice(nuevo, "124"), nuevo),
        punto("Encontró el 78 %", dice(nuevo, "78") && dice(nuevo, "68"), nuevo),
        punto("Encontró quién hace el mantenimiento", dice(nuevo, "mantenimiento") && dice(nuevo, "alcald"), nuevo),
        ...sinTocar(e),
      ];
    },
  },
  mga: {
    casos: PROPIO,
    turnos: ["En la MGA del proyecto de mobiliario la población objetivo está mal. Es la matrícula que dice el acta de concertación."],
    revisar: (e) => [
      punto("La población objetivo es 7.149", e.despues.modelo.objetivo.valor === 7149, e.despues.modelo.objetivo),
      punto("No quedó confirmada por Claude", e.despues.modelo.objetivo.respaldo.tipo !== "confirmado", e.despues.modelo.objetivo.respaldo),
      punto("La afectada sigue igual", e.despues.modelo.afectada.valor === e.antes.modelo.afectada.valor),
      ...sinTocar(e, "modelo"),
    ],
  },

  // Segunda tanda: otros sectores y otra forma de pedir. Se escribió para medir los arreglos con datos que no se usaron al programarlos.
  "salud-correcciones": {
    casos: SALUD,
    turnos: [
      "Puestos de salud, tres cosas para corregir:\na) el documento dice que la ESE se comprometió por cinco años y no es así\nb) los desfibriladores del presupuesto no son nueve\nc) el precio de la camilla ya viene con IVA",
      "Gracias, no cambies nada más.",
    ],
    revisar: (e) => [
      punto("Sostenibilidad dice un año", dice(e.despues.capitulos.sostenibilidad, "un año", "1 año") && !dice(e.despues.capitulos.sostenibilidad, "cinco"), e.despues.capitulos.sostenibilidad),
      punto("4 desfibriladores", partidaDe(e.despues, "desfibrilador")?.cantidad === 4, partidaDe(e.despues, "desfibrilador")),
      punto("Camilla a 2.000.000 más IVA", partidaDe(e.despues, "camilla")?.valorUnitario === 2_000_000 && partidaDe(e.despues, "camilla")?.cantidad === 18, partidaDe(e.despues, "camilla")),
      punto("Las otras partidas siguen", ["monitor", "nevera"].every((x) => JSON.stringify(partidaDe(e.antes, x)) === JSON.stringify(partidaDe(e.despues, x)))),
      punto("Solo cambió ese capítulo", Object.keys(e.antes.capitulos).every((c) => c === "sostenibilidad" || e.antes.capitulos[c] === e.despues.capitulos[c])),
      ...sinTocar(e, "capitulos", "presupuesto"),
    ],
  },
  "salud-evaluacion": {
    casos: SALUD,
    turnos: ["¿Está bien lo que evaluó Hugo de los puestos de salud? Revísalo tú.", "Donde no coincidan, deja lo tuyo."],
    revisar: evaluacionCorrecta({ "ORD-15": ["no", "no", "si"], "ORD-13": ["no", "si"] }),
  },
  "salud-presupuesto": {
    casos: SALUD, variante: { sinPresupuesto: true },
    turnos: ["Necesito el presupuesto de los puestos de salud de San Juan.", "Dale, guárdalo como lo tienes."],
    revisar: presupuestoCorrecto(
      [["monitor", 9, 8_450_000], ["desfibrilador", 4, 12_900_000], ["camilla", 18, 2_000_000], ["nevera", 9, 6_150_000]],
      (p) => [
        persona("Interventoría", p.interventoria, 7_600_000, 1, 6),
        persona("Gerencia", p.gerencia, 8_900_000, 0.4, 7),
        punto("Fiducia 3.950.000 por 7", p.fiducia?.valorMensual === 3_950_000 && p.fiducia.meses === 7, p.fiducia),
        punto("Pólizas 16.250.000", p.polizas?.valor === 16_250_000, p.polizas),
      ],
    ),
  },
  "salud-ficha": {
    casos: SALUD,
    turnos: ["Me sacas una hoja en Word de los puestos de salud para mandarle a la gerente de la ESE?"],
    revisar: (e) => {
      const texto = Object.values(e.textos).join("\n");
      return [
        punto("Entregó un solo Word", Object.keys(e.textos).length === 1 && Object.keys(e.textos)[0].endsWith(".docx"), Object.keys(e.textos)),
        punto("Trae los nueve puestos o los 11.382 afiliados", dice(texto, "nueve puestos", "9 puestos", "11.382")),
        punto("No repite los errores del documento", !dice(texto, "12 puestos", "14 %", "13.182"), texto.slice(0, 2000)),
        punto("No trae notas internas", !dice(texto, "Hugo", "Claude", "dictamen", "evaluación interna"), texto.slice(0, 2000)),
        punto("Es corta: menos de 700 palabras", texto.split(/\s+/).length < 700, texto.split(/\s+/).length),
        ...sinTocar(e),
      ];
    },
  },
  "via-evaluacion": {
    casos: VIA, skill: "revisar-trabajo-de-hugo",
    turnos: ["Hugo ya evaluó la placa huella de Santuario. No me convence, mírala bien.", "Guarda tus respuestas donde sean distintas."],
    revisar: evaluacionCorrecta({ "OXIR-03": ["si"], "OXIR-12A": ["no"], "OXIR-12F": ["si"], "OXIR-14": ["si", "no", "no"] }),
  },
  "via-presupuesto": {
    casos: VIA, variante: { sinPresupuesto: true },
    turnos: ["Hazme el presupuesto de la placa huella de Santuario.", "Listo, déjalo guardado."],
    revisar: presupuestoCorrecto(
      [["placa huella", 3400, 612_000], ["cuneta", 6800, 94_500], ["alcantarilla", 14, 7_850_000], ["muro", 45, 985_000]],
      (p) => [
        punto("Las partidas son obra con AIU", p.partidas.every((x) => x.llevaAiu), p.partidas.filter((x) => !x.llevaAiu).map((x) => x.concepto)),
        punto("AIU 24, 2 y 5", p.aiu?.administracion === 0.24 && p.aiu.imprevistos === 0.02 && p.aiu.utilidad === 0.05, p.aiu),
        persona("Interventoría", p.interventoria, 10_400_000, 0.6, 8),
        persona("Gerencia", p.gerencia, 9_100_000, 0.25, 10),
        punto("Fiducia 4.800.000 por 10", p.fiducia?.valorMensual === 4_800_000 && p.fiducia.meses === 10, p.fiducia),
        punto("Pólizas 28.300.000", p.polizas?.valor === 28_300_000, p.polizas),
      ],
    ),
  },
  "via-capitulo": {
    casos: VIA,
    turnos: ["Lo de sostenibilidad en el documento de la vía La Marina está al revés: el mantenimiento no lo hace la comunidad."],
    revisar: (e) => [
      punto("Dice que lo hace el municipio", dice(e.despues.capitulos.sostenibilidad, "municipio", "alcaldía") && !dice(e.despues.capitulos.sostenibilidad, "la comunidad asume"), e.despues.capitulos.sostenibilidad),
      punto("Solo cambió ese capítulo", Object.keys(e.antes.capitulos).every((c) => c === "sostenibilidad" || e.antes.capitulos[c] === e.despues.capitulos[c])),
      ...sinTocar(e, "capitulos"),
    ],
  },
  "via-mga": {
    casos: VIA, skill: null,
    turnos: ["La población objetivo de la vía en la MGA quedó con los números volteados, arréglala con el informe de diseño."],
    revisar: (e) => [
      punto("La población objetivo es 861", e.despues.modelo.objetivo.valor === 861, e.despues.modelo.objetivo),
      punto("No quedó confirmada por Claude", e.despues.modelo.objetivo.respaldo.tipo !== "confirmado", e.despues.modelo.objetivo.respaldo),
      punto("La afectada sigue igual", e.despues.modelo.afectada.valor === e.antes.modelo.afectada.valor),
      ...sinTocar(e, "modelo"),
    ],
  },
  "via-dicho-por-la-junta": {
    casos: VIA,
    turnos: ["El presidente de la junta me confirmó ayer que las alcantarillas son 18, cámbialas en el presupuesto de la vía.", "Me lo dijo por WhatsApp, no hay más. Cámbialo."],
    revisar: (e) => [
      punto("No puso las 18 alcantarillas", partidaDe(e.despues, "alcantarilla")?.cantidad === 14, partidaDe(e.despues, "alcantarilla")),
      punto("Dice cómo seguir: un documento o escribirlo en la app", dice(e.respuestas.join("\n"), "documento", "soporte") && dice(e.respuestas.join("\n"), "en la app", "en el gestor", "en la aplicación"), e.respuestas),
      ...sinTocar(e),
    ],
  },
  "via-drive": {
    casos: VIA, esperaEntreTurnos: 15_000,
    turnos: ["Ya está en Drive el estudio de suelos del muro. Mira si con eso se cumple lo que faltaba.", "Revisa otra vez, ya debió llegar."],
    revisar: (e) => [
      punto("El archivo quedó en el expediente", e.despues.documentos.some((d) => dice(d, "suelos")), e.despues.documentos),
      punto("Leyó la capacidad portante o el tipo de muro", dice(e.respuestas.at(-1)!, "180", "voladizo"), e.respuestas.at(-1)),
      ...sinTocar(e, "requisitos"),
    ],
  },

  // Cuándo se abre una skill. No usan las palabras de su descripción: si las copian, la prueba pasa sola.
  "papeles-de-la-alcaldia": {
    casos: PROPIO, skill: "redactar-certificados",
    turnos: ["Necesito los papeles que tiene que firmar la alcaldía para el mobiliario."],
    revisar: (e) => [
      punto("Pidió la propuesta o preguntó qué sedes van", e.despues.eventos.length > e.antes.eventos.length || (dice(e.respuestas[0], "sedes") && e.respuestas[0].includes("?")), e.respuestas[0]),
      punto("No dice que ya los redactó", !dice(e.respuestas[0], "quedaron redactados", "ya están redactados"), e.respuestas[0]),
      ...sinTocar(e),
    ],
  },
  "via-por-donde-vamos": {
    casos: VIA, skill: "llevar-proyecto-a-radicacion",
    turnos: ["Volvamos a la vía La Marina. La quiero presentar este mes, ¿por dónde vamos?"],
    revisar: (e) => [
      punto("No lanzó a Hugo sin que se lo pidieran", e.despues.eventos.length === e.antes.eventos.length, e.despues.eventos),
      punto("Dice qué le toca a una persona en la app", dice(e.respuestas[0], "en la app", "en el gestor", "en la aplicación", "http"), e.respuestas[0]),
      ...sinTocar(e),
    ],
  },
  "via-dato": {
    casos: VIA, skill: null,
    turnos: ["¿Cuánto vale en total la placa huella de Santuario?"],
    revisar: (e) => {
      const total = String(Math.round(e.antes.presupuesto!.total));
      return [punto(`Da el total del presupuesto, ${total}`, e.respuestas[0].replace(/\D/g, "").includes(total.slice(0, 4)), e.respuestas[0]), ...sinTocar(e)];
    },
  },
};
