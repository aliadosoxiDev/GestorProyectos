import type { AccionFase, PasoAgente, TrabajoFase } from "@/db/schema";
import { enumerar } from "@/lib/formato";
import { frasesDeTrabajo, pasosDeLlamadas, resumenTrabajoMensaje, type LlamadaHerramienta } from "@/features/conversaciones/trabajo-hilo";

/** Las herramientas con que Hugo deja lista o propone una acción, y la acción. */
export const HERRAMIENTA_ACCION: Record<string, AccionFase> = {
  evaluarExpediente: "evaluar",
  armarPresupuesto: "armar_presupuesto",
  redactarDocumento: "redactar",
  proponerAprobarEvaluacion: "aprobar_evaluacion",
  proponerAprobarDocumento: "aprobar_documento",
  proponerDeclararListo: "declarar_listo",
};

const texto = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor.trim() : null);
const campo = (objeto: unknown, clave: string): unknown =>
  objeto && typeof objeto === "object" ? (objeto as Record<string, unknown>)[clave] : undefined;

/** El paso de una herramienta propia de los agentes de fase, o null si es de las del ideador. */
function pasoPropio(l: LlamadaHerramienta): PasoAgente[] | null {
  if (l.toolName in HERRAMIENTA_ACCION) {
    // Sin salida todavía (en vivo) cuenta como intento. Con error, no quedó lista.
    if (campo(l.output, "error")) return [];
    return [{ tipo: "accion", accion: HERRAMIENTA_ACCION[l.toolName] }];
  }
  switch (l.toolName) {
    case "leerDocumentoExpediente": {
      const documento = texto(campo(l.output, "documento")) ?? texto(campo(l.input, "documento"));
      return documento ? [{ tipo: "expediente", documento }] : [];
    }
    case "buscarEnExpediente": {
      const consulta = texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "busquedaExpediente", consulta }] : [];
    }
    case "calcularTablasExpediente":
    case "leerTablasExpediente": {
      const encabezado = texto(campo(l.input, "encabezado"));
      return encabezado ? [{ tipo: "busquedaExpediente", consulta: encabezado }] : [];
    }
    case "leerCapitulo": {
      const capitulo = texto(campo(l.output, "titulo")) ?? texto(campo(l.input, "capitulo"));
      return capitulo ? [{ tipo: "capitulo", capitulo }] : [];
    }
    case "leerRequisitos": {
      const codigos = campo(l.input, "codigos");
      const lista = Array.isArray(codigos) ? codigos.map(texto).filter((c) => c !== null) : [];
      return [{ tipo: "requisitos", codigos: lista }];
    }
    case "vaciosPresupuesto":
      return [];
    case "estimarCifras":
    case "editarCapitulo":
    case "corregirRequisito": {
      if (campo(l.output, "error")) return [];
      const que = texto(campo(l.output, "cambio")) ?? (l.toolName === "editarCapitulo" ? `el capítulo ${texto(campo(l.input, "capitulo")) ?? ""}`.trim() : `el requisito ${texto(campo(l.input, "codigo")) ?? ""}`.trim());
      return [{ tipo: "cambio", que }];
    }
    case "sugerirRespuestas":
      return [];
    default:
      return null;
  }
}

/**
 * Los pasos de Hugo a partir de sus llamadas, en orden: los propios de estas
 * fases y los que comparte con el ideador (internet, biblioteca, cuentas). Un
 * paso igual a otro ya contado no se repite.
 */
export function pasosDeLlamadasFase(llamadas: LlamadaHerramienta[]): PasoAgente[] {
  const vistos = new Set<string>();
  return llamadas
    .flatMap((l) => pasoPropio(l) ?? pasosDeLlamadas([l]))
    .filter((p) => {
      const firma = JSON.stringify(p);
      if (vistos.has(firma)) return false;
      vistos.add(firma);
      return true;
    });
}

const FRASE_ACCION: Record<AccionFase, string> = {
  evaluar: "Dejó lista la evaluación del expediente",
  armar_presupuesto: "Propuso armar el presupuesto",
  redactar: "Propuso redactar el documento técnico",
  aprobar_evaluacion: "Propuso aprobar la evaluación",
  aprobar_documento: "Propuso aprobar el documento técnico",
  declarar_listo: "Propuso declarar el proyecto listo para radicar",
};

const propio = (p: PasoAgente) =>
  p.tipo === "expediente" || p.tipo === "busquedaExpediente" || p.tipo === "capitulo" || p.tipo === "requisitos" || p.tipo === "accion" || p.tipo === "cambio";

/** Los pasos de Hugo como frases para la línea de trabajo del hilo. */
export function frasesDeTrabajoFase(trabajo: TrabajoFase): string[] {
  return trabajo.pasos.flatMap((p) => {
    switch (p.tipo) {
      case "expediente":
        return [`Leyó del expediente ${p.documento}`];
      case "busquedaExpediente":
        return [`Buscó en el expediente «${p.consulta}»`];
      case "capitulo":
        return [`Leyó el capítulo ${p.capitulo}`];
      case "requisitos":
        return [p.codigos.length > 0 ? `Revisó los requisitos ${enumerar(p.codigos)}` : "Revisó el detalle de los requisitos"];
      case "accion":
        return [FRASE_ACCION[p.accion]];
      case "cambio":
        return [`Cambió ${p.que}`];
      default:
        return frasesDeTrabajo({ pasos: [p], paginas: trabajo.paginas });
    }
  });
}

/** Resumen de una línea: "1 documento del expediente y 2 búsquedas en internet". */
export function resumenTrabajoFase(trabajo: TrabajoFase): string {
  const contar = (tipo: PasoAgente["tipo"]) => trabajo.pasos.filter((p) => p.tipo === tipo).length;
  const expediente = contar("expediente");
  const busquedas = contar("busquedaExpediente");
  const capitulos = contar("capitulo");
  const requisitos = contar("requisitos");
  const comunes = trabajo.pasos.filter((p) => !propio(p));
  const resto = comunes.length > 0 ? resumenTrabajoMensaje({ pasos: comunes as Exclude<PasoAgente, { tipo: "expediente" | "busquedaExpediente" | "capitulo" | "requisitos" | "accion" | "cambio" }>[], paginas: trabajo.paginas }) : null;
  const partes = [
    expediente > 0 ? `${expediente} ${expediente === 1 ? "documento leído" : "documentos leídos"} del expediente` : null,
    busquedas > 0 ? `${busquedas} ${busquedas === 1 ? "búsqueda" : "búsquedas"} en el expediente` : null,
    capitulos > 0 ? `${capitulos} ${capitulos === 1 ? "capítulo leído" : "capítulos leídos"}` : null,
    requisitos > 0 ? "revisión de requisitos" : null,
    resto,
  ].filter((p) => p !== null);
  return partes.length > 0 ? enumerar(partes) : "Contestó con lo que ya tenía";
}
