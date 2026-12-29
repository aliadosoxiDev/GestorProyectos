import type { FichaMaestra, PendienteCertificado, RevisionPaquete } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";
import { CERTIFICADOS_OXI_R } from "./catalogo";
import { porResolver } from "./pendientes";
import { faltaIdMga } from "./ficha-maestra";

type Fila = { tipo: string; ambito: string; descartado: boolean; pendientes: PendienteCertificado[] };

/** El documento que el equipo quitó y que un aviso pide de vuelta. */
export const quitadoQueFalta = <T extends { tipo: string; ambito: string; descartado: boolean }>(filas: readonly T[], falta: { tipo: string; ambito: string }) =>
  filas.find((f) => f.descartado && f.tipo === falta.tipo && claveEncabezado(f.ambito) === claveEncabezado(falta.ambito)) ?? null;

/** Las notas de firma y los campos de la entidad se conservan en los borradores. */
export function controlEnvio(filas: Fila[], ficha: FichaMaestra | null, vigente: boolean, revision: RevisionPaquete | null) {
  const activos = filas.filter(f => !f.descartado);
  const control = ficha?.control;
  const bloqueos = new Set(control?.errores);
  /** Qué documento falta en cada aviso, para devolverlo desde ahí si el equipo lo quitó. */
  const faltantes: { aviso: string; tipo: string; ambito: string }[] = [];
  const falta = (aviso: string, tipo: string, ambito: string) => {
    bloqueos.add(aviso);
    faltantes.push({ aviso, tipo, ambito });
  };
  if (!control) bloqueos.add("Vuelve a redactar el paquete para comprobar su cobertura.");
  if (!vigente) bloqueos.add("Hay documentos sin terminar, eliminados o desactualizados.");
  if (!revision || revision.error) bloqueos.add("Falta completar la revisión cruzada.");
  for (const h of revision?.bloqueos ?? []) bloqueos.add(h);
  for (const tipo of CERTIFICADOS_OXI_R) {
    if (!tipo.propuesto && !activos.some(f => f.tipo === tipo.id)) bloqueos.add(`Falta el ${tipo.nombre.toLowerCase()}.`);
  }
  const seleccion = ficha?.seleccion;
  if (control && !seleccion) bloqueos.add("Prepara una nueva propuesta para confirmar los documentos y los datos MGA.");
  if (seleccion && !seleccion.aprobadas) bloqueos.add("Confirma la ficha y los documentos del paquete.");
  if (faltaIdMga(ficha)) bloqueos.add("Falta el ID MGA del proyecto. Los documentos lo llevan por llenar.");
  for (const esperado of seleccion?.aprobadas ?? []) {
    if (esperado.tipo === "alcalde") continue;
    if (!activos.some(f => f.tipo === esperado.tipo && f.ambito === esperado.ambito)) {
      falta(`Falta el documento aprobado para ${esperado.ambito} (${esperado.tipo}). Inclúyelo de nuevo o prepara otra propuesta.`, esperado.tipo, esperado.ambito);
    }
  }
  const alcaldes = new Set(activos.filter(f => f.tipo === "alcalde").map(f => claveEncabezado(f.ambito)));
  const esperados = control?.departamental ? control.municipios : [];
  for (const m of esperados) {
    if (!alcaldes.has(claveEncabezado(m))) falta(`Falta el certificado del alcalde de ${m}.`, "alcalde", m);
  }
  return {
    bloqueos: [...bloqueos],
    faltantes,
    alcaldes: alcaldes.size,
    esperados: esperados.length,
    etnicos: activos.filter(f => f.tipo === "etnico").length,
    cotizaciones: activos.filter(f => f.tipo === "cotizacion").length,
    pendientes: activos.reduce((n, f) => n + porResolver(f.pendientes), 0),
  };
}
