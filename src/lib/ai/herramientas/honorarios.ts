import "server-only";
import { z } from "zod";
import { consultarSocrata } from "./datos-abiertos";
import { departamentoDe } from "./precios-unitarios";
import type { DocumentoWeb } from "./lectura-web";

/**
 * Estimaciones mensuales a partir del valor y la duración de contratos de
 * prestación de servicios de gobernaciones. Se consulta SECOP II sin datos personales
 * del contratista.
 */

/** Cuándo sirven estas cifras: va en la herramienta y en las instrucciones de los chats. */
export const REGLA_HONORARIOS =
  "Los honorarios de las gobernaciones solo sirven como precio de referencia en proyectos de mobiliario escolar en educación (tipología Mobiliario escolar y menaje). " +
  "En cualquier otro proyecto, también en dotación tecnológica, la gerencia y la interventoría se sustentan con cotizaciones: dilo, ofrece redactar la solicitud de cotización y, si de todos modos te piden la cifra, preséntala solo como orientación que no sustenta el presupuesto.";

const CONJUNTO = "jbjy-vk9h";
export const PAGINA_SECOP_II = "https://www.datos.gov.co/Estad-sticas-Nacionales/SECOP-II-Contratos-Electr-nicos/jbjy-vk9h";

/**
 * NIT sin dígito de verificación de cada gobernación, por el nombre del
 * departamento en la DIVIPOLA. SECOP II lo guarda con y sin dígito. Tolima,
 * Guainía, Guaviare, Vaupés y Vichada casi no publican contratos ahí.
 */
export const GOBERNACIONES: Record<string, number> = {
  "Amazonas": 899999336,
  "Antioquia": 890900286,
  "Arauca": 800102838,
  "Archipiélago de San Andrés, Providencia y Santa Catalina": 892400038,
  "Atlántico": 890102006,
  "Bolívar": 890480059,
  "Boyacá": 891800498,
  "Caldas": 890801052,
  "Caquetá": 800091594,
  "Casanare": 892099216,
  "Cauca": 891580016,
  "Cesar": 892399999,
  "Chocó": 891680010,
  "Córdoba": 800103935,
  "Cundinamarca": 899999114,
  "Huila": 800103913,
  "La Guajira": 892115015,
  "Magdalena": 800103920,
  "Meta": 892000148,
  "Nariño": 800103923,
  "Norte de Santander": 800103927,
  "Putumayo": 800094164,
  "Quindío": 890001639,
  "Risaralda": 891480085,
  "Santander": 890201235,
  "Sucre": 892280021,
  "Valle del Cauca": 890399029,
};

/** Dígito de verificación del NIT según la DIAN. */
export function digitoVerificacion(nit: number) {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const suma = [...String(nit)].reverse().reduce((s, d, i) => s + Number(d) * pesos[i], 0);
  const resto = suma % 11;
  return resto > 1 ? 11 - resto : resto;
}

export const NIVELES = ["especializado", "profesional", "tecnico", "apoyo"] as const;
type Nivel = (typeof NIVELES)[number];
const NOMBRE_NIVEL: Record<Nivel, string> = {
  especializado: "Profesional especializado",
  profesional: "Profesional",
  tecnico: "Técnico o tecnólogo",
  apoyo: "Apoyo a la gestión",
};

/** El nivel sale del objeto del contrato, en el servidor de Datos Abiertos. */
const NIVEL_SQL = "case(" + [
  "upper(objeto_del_contrato) like '%ESPECIALIZAD%','especializado'",
  "upper(objeto_del_contrato) like '%PROFESIONAL%','profesional'",
  "upper(objeto_del_contrato) like '%T_CNIC%' OR upper(objeto_del_contrato) like '%TECN_L_G%','tecnico'",
  "true,'apoyo'",
].join(",") + ")";

const vacias = new Set(["de", "del", "la", "el", "los", "las", "y", "para", "en", "con", "como", "por", "una", "un"]);

/**
 * Condiciones LIKE por palabra del cargo. Se quita el final variable (o, a, es, s)
 * para cubrir género y número, y las vocales interiores van como comodín porque
 * SECOP escribe con y sin tilde.
 */
export function condicionesCargo(cargo: string) {
  const plano = cargo.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "");
  return plano.split(/[^A-Z0-9]+/).filter((p) => p.length >= 3 && !vacias.has(p.toLowerCase())).map((p) => {
    const raiz = p.length > 5 ? p.replace(/(ES|AS|OS|A|O|S)$/, "") : p;
    const patron = raiz.length > 2 ? raiz[0] + raiz.slice(1, -1).replace(/[AEIOU]/g, "_") + raiz.at(-1) : raiz;
    return `upper(objeto_del_contrato) like '%${patron}%'`;
  });
}

/** Meses de una duración de SECOP II (90 Dia(s), 6 Mes(es), 1 Año(s)). Los días cuentan por 30. */
export function mesesDe(duracion: string) {
  const m = duracion.match(/^(\d+)\s*(Dia|Día|Semana|Mes|Año)/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unidad = m[2].toLowerCase();
  if (unidad.startsWith("d")) return n / 30;
  if (unidad.startsWith("s")) return (n * 7) / 30;
  if (unidad.startsWith("m")) return n;
  return n * 12;
}

const filaGeneral = z.object({ v: z.string(), d: z.string(), n: z.enum(NIVELES) });
const filaCargo = filaGeneral.extend({
  id_contrato: z.string(),
  objeto_del_contrato: z.string(),
  fecha_de_firma: z.string(),
  urlproceso: z.object({ url: z.string() }).optional(),
});
type FilaGeneral = z.infer<typeof filaGeneral>;
type FilaCargo = z.infer<typeof filaCargo>;

type Honorario = { nivel: Nivel; mensual: number; enMeses: boolean };

/** Honorario mensual del contrato. Se descartan los de menos de un mes, que no permiten comparar meses completos. */
function honorario(fila: FilaGeneral): Honorario | null {
  const meses = mesesDe(fila.d);
  const valor = Number(fila.v);
  if (!meses || meses < 1 || !(valor > 0)) return null;
  return { nivel: fila.n, mensual: Math.round(valor / meses), enMeses: /mes/i.test(fila.d) };
}

const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function percentil(ordenados: number[], p: number) {
  const i = (ordenados.length - 1) * p;
  const bajo = Math.floor(i);
  return Math.round(ordenados[bajo] + (ordenados[Math.ceil(i)] - ordenados[bajo]) * (i - bajo));
}

/**
 * Por nivel: percentiles 10, 50 y 90, y los honorarios que más se repiten en
 * contratos pactados por meses. La frecuencia no acredita una tarifa oficial.
 */
export function resumirHonorarios(honorarios: Honorario[]) {
  return NIVELES.flatMap((nivel) => {
    const delNivel = honorarios.filter((h) => h.nivel === nivel);
    if (!delNivel.length) return [];
    const ordenados = delNivel.map((h) => h.mensual).sort((a, b) => a - b);
    const veces = new Map<number, number>();
    for (const h of delNivel) if (h.enMeses) veces.set(h.mensual, (veces.get(h.mensual) ?? 0) + 1);
    const frecuentes = [...veces].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
    return [{ nivel, contratos: delNivel.length, p10: percentil(ordenados, 0.1), mediana: percentil(ordenados, 0.5), p90: percentil(ordenados, 0.9), frecuentes }];
  });
}

function tabla(resumen: ReturnType<typeof resumirHonorarios>) {
  return [
    "| Nivel | Contratos | Percentil 10 | Mediana | Percentil 90 | Honorarios más repetidos (contratos) |",
    ...resumen.map((r) =>
      `| ${NOMBRE_NIVEL[r.nivel]} | ${r.contratos} | ${miles(r.p10)} | ${miles(r.mediana)} | ${miles(r.p90)} | ${r.frecuentes.map(([v, n]) => `${miles(v)} (${n})`).join(", ") || "ninguno"} |`),
  ];
}

const MAX_EJEMPLOS = 8;
const POCOS = 30;

export function informeHonorarios({ departamento, desde, hasta, general, cargo, conCargo }: {
  departamento: string; desde: string; hasta: string; general: FilaGeneral[]; cargo?: string; conCargo?: FilaCargo[];
}) {
  const honorarios = general.flatMap((f) => honorario(f) ?? []);
  const lineas = [
    `Honorarios mensuales estimados a partir de los contratos de prestación de servicios con personas naturales de la Gobernación de ${departamento} publicados en SECOP II (Datos Abiertos, conjunto ${CONJUNTO}), firmados entre ${desde} y ${hasta}.`,
    "Estas estimaciones no constituyen una tabla oficial de honorarios. Se divide el valor del contrato por su duración en meses de 30 días. Se excluyen los contratos de menos de un mes.",
    "El nivel sale del objeto del contrato: especializado si dice especializado, profesional si dice profesional, técnico si dice técnico o tecnólogo, y apoyo a la gestión el resto.",
    ...(honorarios.length > 0 && honorarios.length < POCOS ? [`Ojo: solo hay ${honorarios.length} contratos en el periodo, la muestra es pequeña.`] : []),
    ...(honorarios.length
      ? [`Referencia general por nivel de la gobernación (${honorarios.length} contratos):`, ...tabla(resumirHonorarios(honorarios))]
      : ["Sin contratos válidos para estimar honorarios por nivel en este periodo."]),
  ];
  let contratosConCargo: number | null = null;
  if (cargo && conCargo) {
    const conHonorario = conCargo.flatMap((f) => {
      const h = honorario(f);
      return h ? [{ fila: f, h }] : [];
    });
    contratosConCargo = conHonorario.length;
    if (!contratosConCargo) {
      lineas.push(`Sin contratos válidos para el cargo ${cargo} en ${departamento} durante este periodo.`);
      if (honorarios.length) lineas.push("Las cifras por nivel corresponden a la gobernación en general, sin filtro por cargo.");
    } else {
      lineas.push(`Contratos cuyo objeto menciona ${cargo} (${contratosConCargo}):`);
      lineas.push(...tabla(resumirHonorarios(conHonorario.map((c) => c.h))));
      lineas.push("Contratos más recientes:", "| Contrato | Firma | Duración | Valor | Honorario mensual | Objeto | Proceso |");
      for (const { fila, h } of conHonorario.slice(0, MAX_EJEMPLOS)) {
        const objeto = fila.objeto_del_contrato.replace(/\s+/g, " ").slice(0, 180);
        lineas.push(`| ${fila.id_contrato} | ${fila.fecha_de_firma.slice(0, 10)} | ${fila.d} | ${miles(Number(fila.v))} | ${miles(h.mensual)} | ${objeto} | ${fila.urlproceso?.url ?? ""} |`);
      }
    }
  }
  return { texto: lineas.join("\n"), contratosConCargo };
}

function consulta(nit: number, desde: string, columnas: string, extra: string[], limite: number) {
  const url = new URL(`https://www.datos.gov.co/resource/${CONJUNTO}.json`);
  url.search = new URLSearchParams({
    $select: `${columnas}valor_del_contrato as v,duraci_n_del_contrato as d,${NIVEL_SQL} as n`,
    $where: [
      `nit_entidad in (${nit},${nit}${digitoVerificacion(nit)})`,
      "tipo_de_contrato='Prestación de servicios'",
      // Solo personas naturales: los contratos con empresas no son honorarios.
      "tipodocproveedor='Cédula de Ciudadanía'",
      `fecha_de_firma >= '${desde}'`,
      "valor_del_contrato > 0",
      ...extra,
    ].join(" AND "),
    $order: "fecha_de_firma DESC",
    $limit: String(limite),
  }).toString();
  return url;
}

/** Contratos de todo un año por gobernación: cambian poco en unas horas. */
const cache = new Map<string, { filas: FilaGeneral[]; vence: number }>();

export async function consultarHonorarios(filtros: { cargo?: string; municipio?: string; departamento?: string }, hoy = new Date()) {
  const { departamento } = departamentoDe(filtros);
  const nit = GOBERNACIONES[departamento];
  if (!nit) {
    throw new Error(`Esta consulta no cubre la Gobernación de ${departamento}. ` +
      `Sugiere comparar con una gobernación cercana e identifica su procedencia. Disponibles: ${Object.keys(GOBERNACIONES).join(", ")}`);
  }
  const hasta = hoy.toISOString().slice(0, 10);
  const inicio = new Date(hoy);
  inicio.setUTCFullYear(inicio.getUTCFullYear() - 1);
  const desde = inicio.toISOString().slice(0, 10);

  const clave = `${nit}:${desde}`;
  let general = cache.get(clave);
  if (!general || general.vence < Date.now()) {
    const filas = z.array(filaGeneral).parse(await consultarSocrata(consulta(nit, desde, "", [], 50_000)));
    general = { filas, vence: Date.now() + 6 * 3600_000 };
    cache.set(clave, general);
  }
  const condiciones = filtros.cargo ? condicionesCargo(filtros.cargo) : [];
  if (filtros.cargo && !condiciones.length) throw new Error("Escribe el cargo con palabras de tres letras o más, por ejemplo ingeniero civil");
  const conCargo = condiciones.length
    ? z.array(filaCargo).parse(await consultarSocrata(
        consulta(nit, desde, "id_contrato,objeto_del_contrato,fecha_de_firma,urlproceso,", condiciones, 2000)))
    : undefined;
  const { texto, contratosConCargo } = informeHonorarios({
    departamento, desde, hasta, general: general.filas, cargo: filtros.cargo, conCargo,
  });
  const documento: DocumentoWeb = {
    url: PAGINA_SECOP_II,
    titulo: `SECOP II, honorarios de la Gobernación de ${departamento}`,
    paginas: [texto],
    pdf: false,
  };
  return { departamento, desde, hasta, contratosConCargo, documento };
}
