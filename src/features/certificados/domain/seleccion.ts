import type { FichaMaestra, PropuestaCertificado } from "@/db/schema";
import type { Aprobacion } from "../schemas";
import { claveEncabezado } from "./anexo";
import { ambitoNormalizado, CERTIFICADOS_OXI_R } from "./catalogo";

export const grupos = { sectorial: "Secretarías", etnico: "Planes de vida o etnodesarrollo", cotizacion: "Solicitudes de cotización" } as const;

export function seleccionarDocumentos(ficha: FichaMaestra, entrada: Aprobacion) {
  const { seleccion, control } = ficha;
  if (!seleccion || seleccion.aprobadas || !control || control.errores.length || ficha.versionAnexo !== entrada.version) {
    throw new Error("Revisa el anexo y actualiza la propuesta antes de aprobar.");
  }
  const filas: PropuestaCertificado[] = CERTIFICADOS_OXI_R.filter(t => !t.propuesto)
    .map(t => ({ tipo: t.id, ambito: "", motivo: "Documento fijo del paquete." }));
  const propuestas = seleccion.propuestas;
  const aprobadas = propuestas.filter(p => p.tipo === "alcalde");
  const municipios = control.municipios;
  for (const tipo of Object.keys(grupos) as (keyof typeof grupos)[]) {
    const vistos = new Set<string>();
    for (const texto of entrada[tipo]) {
      const ambito = tipo === "etnico" ? ambitoNormalizado(texto, municipios) : texto.replace(/\s+/g, " ");
      if (!ambito || (tipo === "etnico" && !municipios.length)) throw new Error(`El municipio ${texto} no figura en el anexo.`);
      const clave = claveEncabezado(ambito);
      if (vistos.has(clave)) throw new Error(`Revisa el documento repetido para ${ambito}.`);
      vistos.add(clave);
      const propuesta = propuestas.find(p => p.tipo === tipo && claveEncabezado(p.ambito) === clave);
      aprobadas.push(propuesta ?? { tipo, ambito, motivo: "Lo incluyó el equipo al aprobar el paquete." });
    }
    if ((!vistos.size || propuestas.some(p => p.tipo === tipo && !vistos.has(claveEncabezado(p.ambito)))) && !entrada.exclusiones) {
      throw new Error(`Explica las exclusiones de ${grupos[tipo].toLowerCase()} o por qué no aplican.`);
    }
  }
  if (control.departamental && municipios.some(m => !aprobadas.some(p => p.tipo === "alcalde" && claveEncabezado(p.ambito) === claveEncabezado(m)))) {
    throw new Error("Faltan alcaldes en la propuesta. Vuelve a preparar el anexo.");
  }
  const identidad = [["Nombre del proyecto", entrada.nombre], ["ID MGA", entrada.mga]];
  const datos = ficha.datos.filter(d => !identidad.some(([campo]) => campo === d.campo));
  for (const [campo, valor] of identidad) {
    datos.push(ficha.datos.find(d => d.campo === campo && d.valor === valor) ??
      { campo, valor, fuente: "Equipo del proyecto", ubicacion: "Confirmación previa a la redacción", versionId: null });
  }
  return {
    fichaMaestra: { ...ficha, datos, seleccion: { propuestas, aprobadas, exclusiones: entrada.exclusiones } },
    filas: [...filas, ...aprobadas],
  };
}
