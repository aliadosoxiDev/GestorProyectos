import type { FuenteIdea, PerfilIdea } from "@/db/schema";
import type { DocumentoVisor } from "@/features/expediente/types";
import { borrarCitas, CITA, escribirCita, partesDeCita } from "@/lib/citas-fuente";
import { claveUrl } from "@/lib/url";

/** Documento de la biblioteca de referencia que se puede enlazar desde una cita del perfil. */
export type ReferenciaCitable = {
  id: string;
  titulo: string;
  archivo: string;
};

/** A dónde lleva hacer clic en la pastilla de una fuente. */
export type DestinoFuente =
  | { tipo: "web"; href: string; dominio: string }
  | { tipo: "expediente"; documentoIndice: number; nombreArchivo: string }
  | { tipo: "biblioteca"; href: string; nombreArchivo: string }
  | { tipo: "evidencia" };

/** Fuente del perfil lista para mostrarse como pastilla interactiva y abrir su original. */
export type FuenteResuelta = {
  /** Posición desde 1, coincide con [1], [2] en el texto y con las tarjetas de Evidencia. */
  numero: number;
  titulo: string;
  /** Nombre corto para la pastilla en línea (dominio o nombre abreviado del documento). */
  etiqueta: string;
  /** Qué dato aporta a la idea. */
  aporta: string;
  url: string | null;
  documento: string | null;
  destino: DestinoFuente;
  /** True si un campo de fuente libre la nombra pero no está en `perfil.fuentes`: no tiene número propio. */
  fueraDeLista?: boolean;
};

export type SegmentoCitado =
  | { tipo: "texto"; texto: string }
  | {
      tipo: "cita";
      numeros: number[];
      /** Dónde está el dato en cada fuente que lo dice, por su número: «p. 74, Tabla 71». */
      lugares?: Record<number, string>;
    };

const URL_HTTP = /^https?:\/\//i;
const URL_EN_TEXTO = /https?:\/\/[^\s)>\]]+/g;
/** "Anexo 1" sin confundirlo con el Anexo 10, 12 o cualquier otro que empiece por 1. */
const ANEXO_1 = /\banexo 1(?!\d)/;

const normalizarTexto = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.\s/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const sinExtension = (nombre: string) =>
  normalizarTexto(nombre.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " "));

/** Dominio legible sin `www.` para mostrar en la pastilla. */
export function dominioDeUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function recortarEtiqueta(texto: string, max = 24): string {
  const limpio = texto.trim().replace(/\.[a-z0-9]{2,5}$/i, "");
  if (limpio.length <= max) return limpio;
  return `${limpio.slice(0, max - 1).trimEnd()}…`;
}

function etiquetaCorta(fuente: Pick<FuenteIdea, "titulo" | "documento">, destino: DestinoFuente): string {
  if (destino.tipo === "web") return destino.dominio;
  const base = fuente.documento?.trim() || fuente.titulo.trim();
  const norm = normalizarTexto(base);
  if (/^anexo 1(?!\d)/.test(norm)) return "Anexo 1";
  if (norm.includes("tabla zomac y pdet")) return "Tabla ZOMAC y PDET";
  if (norm.includes("decreto") && norm.includes("1389")) return "Decreto 1389";
  if (norm.includes("manual operativo") && (norm.includes("reconstruccion") || norm.includes("oxi-r") || norm.includes("oxir"))) {
    return "Manual OXI-R";
  }
  if (norm.includes("manual operativo")) return "Manual Operativo";
  return recortarEtiqueta(base);
}

/** Números de cita `[1]`, `[1, 2]`, `[1, p. 74]` que aparecen en un texto, en orden y sin repetir. */
export function citasEnTexto(texto: string | null | undefined): number[] {
  if (!texto) return [];
  return [...new Set((texto.match(CITA) ?? []).flatMap((c) => partesDeCita(c).map((p) => p.fuente)))];
}

/** Citas `[n]` cuyo número no existe en `1..totalFuentes`. */
export function citasFueraDeRango(texto: string | null | undefined, totalFuentes: number): number[] {
  return citasEnTexto(texto).filter((n) => n < 1 || n > totalFuentes);
}

/** Quita los marcadores `[1]`, `[1, 2]`, `[1, p. 74]` dejando la puntuación y los espacios limpios. */
export function quitarCitas(texto: string): string {
  return borrarCitas(texto)
    .replace(/\s+([.,:)!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Copia del perfil con `cambiar` aplicado a cada texto donde el modelo pudo
 * poner citas `[n]`. Deja igual los catálogos, las cifras, los soportes y los
 * vacíos.
 */
function mapearTextos(perfil: PerfilIdea, cambiar: (texto: string) => string): PerfilIdea {
  const nulable = (t: string | null) => (t === null ? null : cambiar(t));
  return {
    ...perfil,
    nombre: cambiar(perfil.nombre),
    resumen: cambiar(perfil.resumen),
    problema: cambiar(perfil.problema),
    causas: perfil.causas.map(cambiar),
    efectos: perfil.efectos.map(cambiar),
    poblacion: { ...perfil.poblacion, descripcion: cambiar(perfil.poblacion.descripcion), fuente: nulable(perfil.poblacion.fuente) },
    objetivoGeneral: cambiar(perfil.objetivoGeneral),
    objetivosEspecificos: perfil.objetivosEspecificos.map(cambiar),
    alternativa: { descripcion: cambiar(perfil.alternativa.descripcion), productos: perfil.alternativa.productos.map(cambiar) },
    localizacion: cambiar(perfil.localizacion),
    vinculoEmergencia: nulable(perfil.vinculoEmergencia),
    alineacion: perfil.alineacion.map((a) => ({ instrumento: cambiar(a.instrumento), como: cambiar(a.como) })),
    costoEstimado: perfil.costoEstimado ? { rango: cambiar(perfil.costoEstimado.rango), base: cambiar(perfil.costoEstimado.base) } : null,
    clasificacion: { ...perfil.clasificacion, justificacion: cambiar(perfil.clasificacion.justificacion) },
  };
}

/** Copia del perfil sin marcadores `[n]` en los textos, para llenar formatos oficiales sin corchetes. */
export function perfilSinCitas(perfil: PerfilIdea): PerfilIdea {
  return mapearTextos(perfil, quitarCitas);
}

/** Los textos del perfil que llevan citas `[n]`, con la etiqueta con que se nombran al equipo y a Hugo. */
export function textosCitables(perfil: PerfilIdea): { etiqueta: string; texto: string }[] {
  const lista = (etiqueta: string, textos: string[]) => textos.map((texto, i) => ({ etiqueta: `${etiqueta} ${i + 1}`, texto }));
  const textos = [
    { etiqueta: "Resumen", texto: perfil.resumen },
    { etiqueta: "Problema central", texto: perfil.problema },
    ...lista("Causa", perfil.causas),
    ...lista("Efecto", perfil.efectos),
    { etiqueta: "Población beneficiaria", texto: perfil.poblacion.descripcion },
    { etiqueta: "Fuente de la población", texto: perfil.poblacion.fuente ?? "" },
    { etiqueta: "Objetivo general", texto: perfil.objetivoGeneral },
    ...lista("Objetivo específico", perfil.objetivosEspecificos),
    { etiqueta: "Alternativa propuesta", texto: perfil.alternativa.descripcion },
    ...lista("Producto", perfil.alternativa.productos),
    { etiqueta: "Vínculo con la emergencia", texto: perfil.vinculoEmergencia ?? "" },
    ...lista("Alineación", perfil.alineacion.map((a) => a.como)),
    { etiqueta: "Base del costo estimado", texto: perfil.costoEstimado?.base ?? "" },
    { etiqueta: "Justificación de la clasificación", texto: perfil.clasificacion.justificacion },
  ];
  return textos.filter((t) => t.texto.length > 0);
}

/** Dónde se cita la fuente `numero`, por etiqueta: "Problema central", "Causa 2". */
export function dondeSeCita(perfil: PerfilIdea, numero: number): string[] {
  return textosCitables(perfil)
    .filter((t) => citasEnTexto(t.texto).includes(numero))
    .map((t) => t.etiqueta);
}

/**
 * Cambia el número de cada cita `[n]` del perfil, para que sigan apuntando a
 * su fuente cuando la lista se corre: al quitar la fuente 2, `[3]` pasa a
 * `[2]`. Solo toca los corchetes: el resto del texto queda igual.
 */
export function renumerarCitas(perfil: PerfilIdea, nuevo: (numero: number) => number): PerfilIdea {
  return mapearTextos(perfil, (texto) =>
    texto.replace(CITA, (cita) => escribirCita(partesDeCita(cita).map((p) => ({ ...p, fuente: nuevo(p.fuente) })))),
  );
}

function buscarEnExpediente(candidatos: string[], documentos: DocumentoVisor[]): number {
  for (const texto of candidatos) {
    const norm = normalizarTexto(texto);
    const base = sinExtension(texto);
    if (!norm) continue;
    const exacto = documentos.findIndex((d) => normalizarTexto(d.nombre) === norm || sinExtension(d.nombre) === base);
    if (exacto !== -1) return exacto;
  }
  for (const texto of candidatos) {
    const base = sinExtension(texto);
    if (base.length < 6) continue;
    const parcial = documentos.findIndex((d) => {
      const docBase = sinExtension(d.nombre);
      return docBase.length >= 6 && (base.includes(docBase) || docBase.includes(base));
    });
    if (parcial !== -1) return parcial;
  }
  return -1;
}

function buscarEnBiblioteca(candidatos: string[], biblioteca: ReferenciaCitable[]): ReferenciaCitable | null {
  for (const texto of candidatos) {
    const norm = normalizarTexto(texto);
    const base = sinExtension(texto);
    if (!norm) continue;
    const exacto = biblioteca.find(
      (b) =>
        normalizarTexto(b.titulo) === norm ||
        normalizarTexto(b.id) === norm ||
        normalizarTexto(b.archivo) === norm ||
        sinExtension(b.archivo) === base,
    );
    if (exacto) return exacto;
  }

  for (const texto of candidatos) {
    const norm = normalizarTexto(texto);
    if (!norm) continue;
    if (ANEXO_1.test(norm)) {
      const anexo1 = biblioteca.find((b) => b.id === "anexo-1-requisitos-viabilidad" || normalizarTexto(b.titulo).startsWith("anexo 1."));
      if (anexo1) return anexo1;
    }
    if (norm.includes("decreto") && norm.includes("1389")) {
      const dec = biblioteca.find((b) => b.id.includes("1389") || normalizarTexto(b.titulo).includes("1389"));
      if (dec) return dec;
    }
    if (norm.includes("manual operativo")) {
      const esOxir = norm.includes("reconstruccion") || norm.includes("oxi-r") || norm.includes("oxir");
      const manual = biblioteca.find((b) =>
        esOxir
          ? b.id === "manual-operativo-oxi-r" || normalizarTexto(b.titulo).includes("reconstruccion")
          : b.id === "manual-operativo-oxi" || (normalizarTexto(b.titulo).includes("manual operativo") && !normalizarTexto(b.titulo).includes("reconstruccion")),
      );
      if (manual) return manual;
    }
    if (norm.length >= 8) {
      const parcial = biblioteca.find((b) => {
        const titulo = normalizarTexto(b.titulo);
        return titulo.includes(norm) || (titulo.length >= 10 && norm.includes(titulo));
      });
      if (parcial) return parcial;
    }
  }
  return null;
}

function resolverDestino(
  fuente: Pick<FuenteIdea, "titulo" | "url" | "documento">,
  documentos: DocumentoVisor[],
  biblioteca: ReferenciaCitable[],
): DestinoFuente {
  if (fuente.url && URL_HTTP.test(fuente.url.trim())) {
    const href = fuente.url.trim();
    const dominio = dominioDeUrl(href);
    if (dominio) return { tipo: "web", href, dominio };
  }

  const candidatos = [fuente.documento, fuente.titulo].filter((x): x is string => Boolean(x?.trim()));
  const idxExp = buscarEnExpediente(candidatos, documentos);
  if (idxExp !== -1) {
    return { tipo: "expediente", documentoIndice: idxExp, nombreArchivo: documentos[idxExp].nombre };
  }

  const bib = buscarEnBiblioteca(candidatos, biblioteca);
  if (bib) {
    return { tipo: "biblioteca", href: `/biblioteca/${bib.id}`, nombreArchivo: bib.titulo };
  }

  return { tipo: "evidencia" };
}

/**
 * Resuelve las fuentes del perfil contra las URL, los documentos subidos al
 * expediente y la biblioteca de referencia.
 */
export function resolverFuentesIdea({
  fuentes,
  documentos = [],
  biblioteca = [],
}: {
  fuentes: FuenteIdea[];
  documentos?: DocumentoVisor[];
  biblioteca?: ReferenciaCitable[];
}): FuenteResuelta[] {
  return fuentes.map((f, i) => {
    const destino = resolverDestino(f, documentos, biblioteca);
    return {
      numero: i + 1,
      titulo: f.titulo,
      etiqueta: etiquetaCorta(f, destino),
      aporta: f.aporta,
      url: f.url,
      documento: f.documento,
      destino,
    };
  });
}

/**
 * La parte de `poblacion.fuente` que dice de dónde sale la cifra. Si empieza
 * por el nombre de una fuente es su primera frase, con su número: lo que sigue
 * puede citar otro documento para descartarlo, y la tarjeta enlazaba ese.
 */
export function fraseDeLaFuente(texto: string, fuentes: readonly { titulo: string; documento: string | null }[]): string {
  const limpio = texto.trim();
  const empiezaPor = (nombre: string | null) =>
    nombre && nombre.trim().length >= 4 && limpio.toLowerCase().startsWith(nombre.trim().toLowerCase()) ? nombre.trim().length : 0;
  const largos = fuentes.map((f) => Math.max(empiezaPor(f.titulo), empiezaPor(f.documento)));
  const largo = Math.max(0, ...largos);
  if (!largo) return texto;
  const numero = largos.indexOf(largo) + 1;
  const resto = limpio.slice(largo).split(/\.\s+(?=\p{Lu})/u)[0];
  return `${limpio.slice(0, largo)} [${numero}]${resto}`;
}

/**
 * Resuelve un campo que nombra su propia fuente en texto libre (como
 * `poblacion.fuente`) hacia una o varias `FuenteResuelta` clicables.
 */
export function resolverFuenteSuelta(
  textoFuente: string | null | undefined,
  fuentes: FuenteResuelta[],
  documentos: DocumentoVisor[] = [],
  biblioteca: ReferenciaCitable[] = [],
): FuenteResuelta[] {
  const limpio = textoFuente?.trim();
  if (!limpio) return [];

  const porNumero = citasEnTexto(limpio)
    .map((n) => fuentes.find((f) => f.numero === n))
    .filter((f): f is FuenteResuelta => Boolean(f));
  if (porNumero.length > 0) return porNumero;

  const urls = limpio.match(URL_EN_TEXTO)?.map((u) => u.replace(/[.,;:]+$/, "")) ?? [];
  if (urls.length > 0) {
    const encontradas: FuenteResuelta[] = [];
    for (const u of urls) {
      const clave = claveUrl(u);
      const existente = clave ? fuentes.find((f) => f.url && claveUrl(f.url) === clave) : undefined;
      if (existente) {
        if (!encontradas.some((e) => e.numero === existente.numero)) encontradas.push(existente);
      } else {
        const dominio = dominioDeUrl(u);
        if (dominio) {
          encontradas.push({
            numero: fuentes.length + encontradas.length + 1,
            titulo: quitarCitas(limpio.replace(u, "").replace(/[,:()]+$/g, "").trim()) || dominio,
            etiqueta: dominio,
            aporta: limpio,
            url: u,
            documento: null,
            destino: { tipo: "web", href: u, dominio },
            fueraDeLista: true,
          });
        }
      }
    }
    if (encontradas.length > 0) return encontradas;
  }

  const norm = normalizarTexto(limpio);
  const coincidencia = fuentes.find((f) => {
    const titulo = normalizarTexto(f.titulo);
    const doc = f.documento ? normalizarTexto(f.documento) : "";
    return (
      (titulo.length >= 4 && (norm.includes(titulo) || titulo.includes(norm))) ||
      (doc.length >= 4 && (norm.includes(doc) || doc.includes(norm)))
    );
  });
  if (coincidencia) return [coincidencia];

  const destino = resolverDestino({ titulo: limpio, url: null, documento: limpio }, documentos, biblioteca);
  if (destino.tipo !== "evidencia") {
    return [
      {
        numero: fuentes.length + 1,
        titulo: limpio,
        etiqueta: etiquetaCorta({ titulo: limpio, documento: limpio }, destino),
        aporta: limpio,
        url: null,
        documento: limpio,
        destino,
        fueraDeLista: true,
      },
    ];
  }

  return [];
}

/**
 * Convierte un texto del perfil en segmentos de texto y citas interactivas a
 * partir de sus marcas `[1]`, `[1, 2]`. Un texto sin marcas (como los de
 * ideaciones anteriores a las citas) queda como texto: sus fuentes siguen en
 * la pestaña Evidencia, pero no se adivina a qué dato respaldan.
 */
export function segmentosConCitas(texto: string, fuentes: FuenteResuelta[]): SegmentoCitado[] {
  const matches = [...texto.matchAll(CITA)];
  if (matches.length === 0) return [{ tipo: "texto", texto }];
  const numerosValidos = new Set(fuentes.map((f) => f.numero));

  const segmentos: SegmentoCitado[] = [];
  let cursor = 0;

  const agregarTexto = (trozo: string) => {
    if (!trozo) return;
    const ultimo = segmentos.at(-1);
    if (ultimo?.tipo === "texto") ultimo.texto += trozo;
    else segmentos.push({ tipo: "texto", texto: trozo });
  };

  for (const match of matches) {
    const inicio = match.index!;
    const antes = texto.slice(cursor, inicio);
    const partes = partesDeCita(match[0]).filter((p) => numerosValidos.has(p.fuente));
    const numeros = partes.map((p) => p.fuente);
    const conLugar = partes.flatMap((p) => (p.lugar ? [[p.fuente, p.lugar] as const] : []));

    cursor = inicio + match[0].length;

    if (numeros.length === 0) {
      // Si un marcador fuera de rango llegó hasta aquí, no se pinta roto: se omite limpio.
      agregarTexto(antes.replace(/\s+$/, ""));
      continue;
    }

    const soloEspacios = antes.trim().length === 0;
    const ultimo = segmentos.at(-1);

    if (soloEspacios && ultimo?.tipo === "cita") {
      // Une `[1][2]` o `[1] [2]` en una sola tira de pastillas sin duplicados.
      for (const n of numeros) {
        if (!ultimo.numeros.includes(n)) ultimo.numeros.push(n);
      }
      if (conLugar.length) ultimo.lugares = { ...Object.fromEntries(conLugar), ...ultimo.lugares };
      continue;
    }

    agregarTexto(antes.replace(/[ \t]+$/, ""));
    segmentos.push({ tipo: "cita", numeros: [...new Set(numeros)], ...(conLugar.length ? { lugares: Object.fromEntries(conLugar) } : {}) });
  }

  agregarTexto(texto.slice(cursor));
  return segmentos;
}
