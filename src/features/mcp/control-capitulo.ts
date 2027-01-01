import type { DatosDocumento } from "@/db/schema";
import type { Lectura } from "@/features/agentes/domain/soportes";
import { cifrasDeProsa, cotejarCifras } from "@/features/ideacion/domain/cotejo-cifras";
import { digitos, lecturas as valoresDe } from "@/features/ideacion/domain/lectura-numeros";
import { MARCADORES, marcadoresDesconocidos, valoresMarcadores, type Marcador } from "@/features/formulacion/vistas";
import { enumerar } from "@/lib/formato";

/**
 * Lo que se le revisa a un cambio de Claude en la prosa del documento técnico.
 * Un marcador perdido se rechaza: la cifra dejaría de seguir al presupuesto.
 * Las cifras solo avisan, porque una bien puesta puede salir de una cuenta o
 * del modelo MGA y el código no lo sabe.
 */

const MARCA = /\{\{\s*([a-z_]+)\s*\}\}/g;
const marcas = (texto: string) => [...texto.matchAll(MARCA)].map((m) => m[1]);
const llaves = (texto: string) => texto.replace(MARCA, "").match(/\{\{|\}\}/g)?.length ?? 0;

/** Por qué no se puede guardar el capítulo por sus marcadores, o null. Mover uno de sitio sí se puede. */
export function marcadoresRotos(antes: string, despues: string): string | null {
  const cuenta = (texto: string, nombre: string) => marcas(texto).filter((m) => m === nombre).length;
  const perdidos = [...new Set(marcas(antes))].filter((m) => cuenta(despues, m) < cuenta(antes, m));
  if (perdidos.length > 0) {
    return `El cambio quita ${enumerar(perdidos.map((m) => `{{${m}}}`))}. Deja el marcador donde va la cifra: el código pone el valor vigente. Si esa frase sobra, se quita en la app con Hugo.`;
  }
  const nuevos = marcadoresDesconocidos(despues).filter((m) => !marcadoresDesconocidos(antes).includes(m));
  if (nuevos.length > 0 || llaves(despues) > llaves(antes)) {
    return `Hay un marcador que no existe${nuevos.length > 0 ? `: ${enumerar(nuevos.map((m) => `{{${m}}}`))}` : " o está mal escrito"}. Los que hay son ${enumerar(Object.keys(MARCADORES).map((m) => `{{${m}}}`))}.`;
  }
  return null;
}

/** «Ley 2155 de 2021», «artículo 800-1», «Tabla 12»: el número identifica un texto, no cuenta nada. */
const REFERENCIA = new RegExp(
  "(?<!\\p{L})(?:" +
    "(?:ley(?:es)?|decretos?(?:\\s+(?:ley|[uú]nico(?:\\s+reglamentario)?))?|resoluci[oó]n(?:es)?|acuerdos?|ordenanzas?|circular(?:es)?|sentencias?|conpes|directivas?|ntc|nsr|iso)" +
    "|(?:art[ií]culos?|arts?\\.|numeral(?:es)?|par[aá]grafos?|tablas?|cuadros?|figuras?|gr[aá]ficas?|anexos?|p[aá]ginas?|p[aá]gs?\\.|cap[ií]tulos?)" +
    ")\\s*(?:n(?:[uú]mero|[°º.]+)\\s*)?(?:[A-Z]{1,3}-?)?\\d[\\d.\\-]*\\d?" +
    "(?:\\s+(?:del?)\\s+(?:\\d{1,2}\\s+de\\s+\\p{L}+\\s+de\\s+)?\\d{4}(?!\\d|[.,]\\d))?",
  "giu",
);

/** Las normas que nombra un texto. Las tablas, páginas y capítulos no son normas. */
const esNorma = (referencia: string) => !/^(?:tabla|cuadro|figura|gr[aá]fica|anexo|p[aá]g|cap[ií]tulo)/i.test(referencia);

export type RevisionDeCifras = {
  /** Lo que la persona tiene que ver antes de guardar. */
  avisos: string[];
  /** Lo que no se cotejó, para decirlo. */
  sinCotejar: string[];
};

type Cambio = { antes: string | null; despues: string | null };
type Cita = { documento: string; fragmento: string };

type Cifra = { cifra: string; sigue: string; multiplicador?: number };

/** Si dos números escritos pueden valer lo mismo: «1.200» y «1200» sí, «2,5» y «25» no. */
const mismoNumero = (a: string, b: string) => valoresDe(a).some((v) => valoresDe(b).includes(v));
const mismaCifra = (a: Cifra, b: Cifra) => a.sigue === b.sigue && a.multiplicador === b.multiplicador && mismoNumero(a.cifra, b.cifra);

/** Los números de un solo dígito, con lo que les sigue. */
const deUnDigito = (texto: string): Cifra[] =>
  [...texto.matchAll(/(?<![\p{L}\d]|\d[.,])(\d)(?![\p{L}\d]|[.,]\d)([\s%$]*\p{L}*)/gu)].map((m) => ({ cifra: m[1], sigue: m[2].trim().toLowerCase() }));
const escrita = (c: Cifra) => `${c.cifra}${c.sigue ? ` ${c.sigue}` : ""}`;

/**
 * Las cifras nuevas de un cambio contra lo que se citó. Una que ya estaba en
 * el mismo fragmento con la misma palabra al lado no es nueva.
 */
export function revisarCifrasNuevas(cambios: readonly Cambio[], citas: readonly Cita[], lecturas: readonly Lectura[], datos: DatosDocumento): RevisionDeCifras {
  const limpio = (texto: string) => texto.replace(MARCA, " ").replace(REFERENCIA, " ");
  const documentos = [...new Set(citas.map((c) => c.documento))];
  const nuevas = cambios
    .flatMap(({ antes, despues }) => {
      const ya = cifrasDeProsa("", limpio(antes ?? ""), []);
      return cifrasDeProsa("", limpio(despues ?? ""), documentos).filter((c) => !ya.some((y) => mismaCifra(y, c)));
    })
    .filter((c, i, todas) => todas.findIndex((x) => mismaCifra(x, c)) === i);

  const enCita = cotejarCifras(nuevas, (d) => citas.filter((c) => c.documento === d).map((c) => c.fragmento).join("\n") || null);
  const enDocumento = cotejarCifras(nuevas, (d) => lecturas.find((l) => l.documento === d)?.texto ?? null);
  const avisos: string[] = [];
  const valores = Object.entries(valoresMarcadores(datos)) as [Marcador, string | null][];
  nuevas.forEach((c, i) => {
    const dicho = `«${escrita(c)}»`;
    const marcador = valores.find(([nombre, valor]) => {
      if (!valor || nombre === "valor_total_letras" || nombre === "anio_magnitud") return false;
      if (nombre === "duracion_meses") return mismoNumero(c.cifra, valor) && c.sigue.startsWith("mes");
      const numero = /\d(?:[\d.,]*\d)?/.exec(valor)?.[0] ?? "";
      return digitos(numero).length > 2 && !c.multiplicador && mismoNumero(numero, c.cifra);
    });
    if (marcador) avisos.push(`${dicho} es el valor de hoy de {{${marcador[0]}}}. Escribe el marcador, para que cambie con el modelo y el presupuesto.`);
    else if (enCita[i].encontrada) return;
    else if (enDocumento[i].encontrada) avisos.push(`${dicho} no está en el fragmento que citaste, pero ese número sí sale en "${enDocumento[i].en!.documento}": ${enDocumento[i].contexto} Comprueba que sea el mismo dato y cita ese fragmento.`);
    else avisos.push(documentos.length > 0 ? `${dicho} no aparece en los documentos citados.` : `${dicho} es una cifra nueva y no trae cita.`);
  });

  const normas = [...new Set(cambios.flatMap(({ antes, despues }) => [...(despues ?? "").matchAll(REFERENCIA)].map((m) => m[0]).filter((n) => esNorma(n) && !antes?.includes(n))))];
  // Un solo dígito sale en cualquier documento: buscarlo no prueba nada, así que se dice. Si reemplaza a otra
  // cifra de lo mismo («15 sedes» por «5 sedes») y la cita no lo trae, es un aviso.
  const cortas: string[] = [];
  const meses = valoresMarcadores(datos).duracion_meses;
  for (const { antes, despues } of cambios) {
    const previo = limpio(antes ?? "");
    const ya: Cifra[] = [...deUnDigito(previo), ...cifrasDeProsa("", previo, [])];
    for (const c of deUnDigito(limpio(despues ?? "")).filter((x) => !ya.some((y) => mismaCifra(y, x)))) {
      const enFragmento = citas.some((cita) => deUnDigito(cita.fragmento).some((x) => x.cifra === c.cifra));
      if (c.cifra === meses && c.sigue.startsWith("mes")) avisos.push(`«${escrita(c)}» es el valor de hoy de {{duracion_meses}}. Escribe el marcador, para que cambie con el modelo y el presupuesto.`);
      else if (c.sigue && !enFragmento && ya.some((y) => y.sigue === c.sigue)) avisos.push(`«${escrita(c)}» reemplaza a otra cifra de lo mismo y no está en lo que citaste.`);
      else cortas.push(escrita(c));
    }
  }
  return {
    avisos,
    sinCotejar: [
      ...(normas.length > 0 ? [`Normas y artículos, que se comprueban en la biblioteca: ${enumerar(normas)}.`] : []),
      ...(cortas.length > 0 ? [`Cifras de un dígito: ${enumerar([...new Set(cortas)])}.`] : []),
      "Las cifras escritas en letras y si cada cita dice lo mismo que la frase.",
    ],
  };
}
