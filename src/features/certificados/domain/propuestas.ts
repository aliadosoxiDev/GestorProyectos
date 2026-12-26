import type { PropuestaCertificado } from "@/db/schema";
import { admiteHonorariosDeReferencia } from "@/features/catalogos/tipologias";
import type { SalidaPlan } from "../schemas";
import { ambitoNormalizado, esDepartamental, esPlaneacion, tipoCertificado } from "./catalogo";
import type { sedesEtnicas } from "./consolidar";

/**
 * Los documentos que Hugo propuso y sí aplican: tipos que se proponen, sin
 * alcaldes si el proyecto es de un municipio ni planeación como secretaría del
 * sector (sus certificados ya van siempre), con el municipio como está en
 * la ficha y sin repetidos.
 */
export function propuestosValidos(propuestos: SalidaPlan["propuestos"], proyecto: { entidad: string | null; municipios: readonly string[] }) {
  const departamental = esDepartamental(proyecto);
  const vistos = new Set<string>();
  return propuestos.flatMap((p) => {
    const tipo = tipoCertificado(p.tipo);
    if (!tipo?.propuesto || (tipo.id === "alcalde" && !departamental)) return [];
    if (tipo.id === "sectorial" && esPlaneacion(p.ambito)) return [];
    // Una secretaría firma un solo certificado con todo: el tema entre paréntesis no abre otro. Un consejo o comité no es una secretaría.
    if (tipo.id === "sectorial" && /^\s*(consejo|comit[eé])\b/i.test(p.ambito)) return [];
    const nombre = tipo.id === "sectorial" ? p.ambito.replace(/\s*\([^)]*\)\s*$/, "") : p.ambito;
    const ambito = tipo.alcance === "municipio" ? ambitoNormalizado(nombre, proyecto.municipios) : nombre.trim().replace(/\s+/g, " ");
    const clave = `${tipo.id}|${ambito.toLowerCase()}`;
    if (!ambito || vistos.has(clave)) return [];
    vistos.add(clave);
    return [{ tipo: tipo.id, ambito, motivo: p.motivo.trim() }];
  });
}

/**
 * Hugo no entregó ni una secretaría ni una cotización que sirva. Todo paquete
 * lleva al menos una cotización, así que la lista está incompleta, no vacía a
 * propósito.
 */
export const sinLista = (validos: readonly { tipo: string }[]) => !validos.some((p) => p.tipo === "sectorial" || p.tipo === "cotizacion");

const NIEGA_EVIDENCIA = /\b(no|sin|ni)\b[^.]*\b(evidencia|cifra|caracteriza\w*|registra\w*|aporta\w*|identifica\w*)/i;

/** Los dos servicios que siempre presta una firma en Obras por Impuestos. */
const SERVICIOS = [
  { ambito: "Gerencia del proyecto", patron: /gerencia/i },
  { ambito: "Interventoría del proyecto", patron: /interventor[ií]a/i },
];

/**
 * Suma lo que el código sabe y Hugo a veces no propone: el certificado étnico
 * de los municipios con instituciones indígenas o etnoeducativas en el anexo,
 * y las cotizaciones de gerencia e interventoría, salvo en mobiliario escolar,
 * donde sirven los honorarios de referencia. El equipo desmarca lo que no va.
 */
export function completarPropuestas({
  propuestas,
  etnicas,
  municipios,
  tipologia,
}: {
  propuestas: readonly PropuestaCertificado[];
  etnicas: ReturnType<typeof sedesEtnicas>;
  municipios: readonly string[];
  tipologia: string | null;
}): { propuestas: PropuestaCertificado[]; avisos: string[] } {
  const lista = [...propuestas];
  const avisos: string[] = [];
  for (const e of etnicas) {
    const ambito = ambitoNormalizado(e.municipio, municipios);
    if (!ambito) continue;
    const matricula = e.matricula > 0 ? ` con ${e.matricula.toLocaleString("es-CO")} estudiantes` : "";
    const dato = `El anexo trae ${e.sedes} ${e.sedes === 1 ? "sede" : "sedes"}${matricula} de instituciones indígenas o etnoeducativas: ${e.instituciones.join(", ")}.`;
    const i = lista.findIndex((p) => p.tipo === "etnico" && p.ambito === ambito);
    if (i >= 0) {
      // El dato contado va primero, y una frase que lo niegue no se conserva.
      const suyo = lista[i].motivo ?? "";
      lista[i] = { ...lista[i], motivo: suyo && !NIEGA_EVIDENCIA.test(suyo) ? `${dato} ${suyo}` : dato };
      continue;
    }
    lista.push({ tipo: "etnico", ambito, motivo: `${dato} Confirma el territorio y la autoridad étnica que firma.` });
    avisos.push(`Hugo no propuso el certificado de plan de vida o etnodesarrollo de ${ambito}. Se agregó porque el anexo trae instituciones indígenas o etnoeducativas.`);
  }
  if (!admiteHonorariosDeReferencia(tipologia)) {
    for (const { ambito, patron } of SERVICIOS) {
      if (lista.some((p) => p.tipo === "cotizacion" && patron.test(p.ambito))) continue;
      lista.push({ tipo: "cotizacion", ambito, motivo: "La presta una firma y su costo se sustenta con cotizaciones. Si el expediente ya las trae, desmárcala." });
    }
  }
  return { propuestas: lista, avisos };
}
