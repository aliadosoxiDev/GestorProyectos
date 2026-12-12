import type { HallazgoHilo, PasoHugo, TrabajoMensaje } from "@/db/schema";
import { enumerar } from "./edicion";
import { fraseVacia } from "./forma";
import { claveUrl } from "./investigacion";

/** Hallazgos que se guardan por respuesta: lo demás va en el texto. */
export const MAX_HALLAZGOS = 8;

/** Título de la sección del informe con lo que Hugo encontró conversando. */
export const SECCION_HALLAZGOS_HILO = "## Encontrado al conversar con el equipo";

/** Una llamada a herramienta tal como la deja el AI SDK en cada paso. */
export type LlamadaHerramienta = { toolName: string; input: unknown; output?: unknown };

const texto = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor.trim() : null);
const campo = (objeto: unknown, clave: string): unknown =>
  objeto && typeof objeto === "object" ? (objeto as Record<string, unknown>)[clave] : undefined;

/**
 * Los pasos de Hugo a partir de sus llamadas a herramientas. La búsqueda de
 * Claude (`web_search`) trae `query`, y la del worker local (`buscar_web`),
 * `consulta`. De un documento de la biblioteca queda el título que devolvió la
 * lectura, o el id que pidió si no lo encontró. La búsqueda de Claude puede
 * repetir una consulta desde su código: un paso igual a otro ya contado no se
 * repite.
 */
export function pasosDeLlamadas(llamadas: LlamadaHerramienta[]): PasoHugo[] {
  const vistos = new Set<string>();
  return llamadas.flatMap(pasoDeLlamada).filter((p) => {
    const firma = JSON.stringify(p);
    if (vistos.has(firma)) return false;
    vistos.add(firma);
    return true;
  });
}

function pasoDeLlamada(l: LlamadaHerramienta): PasoHugo[] {
  switch (l.toolName) {
    case "web_search":
    case "buscar_web": {
      const consulta = texto(campo(l.input, "query")) ?? texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "web", consulta }] : [];
    }
    case "leer_pagina": {
      const url = texto(campo(l.input, "url"));
      return url ? [{ tipo: "pagina", url }] : [];
    }
    case "buscarEnReferencia": {
      const consulta = texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "biblioteca", consulta }] : [];
    }
    case "leerReferencia": {
      const documento = texto(campo(l.output, "titulo")) ?? texto(campo(l.input, "documento"));
      return documento ? [{ tipo: "referencia", documento }] : [];
    }
    case "calcular": {
      const expresiones = campo(l.input, "expresiones");
      const etiquetas = Array.isArray(expresiones) ? expresiones.map((e) => texto(campo(e, "etiqueta"))).filter((e) => e !== null) : [];
      return etiquetas.length > 0 ? [{ tipo: "calculo", etiquetas }] : [];
    }
    case "editarFicha": {
      // Sin salida todavía (en vivo) o si se negó: queda el intento sin detalle.
      const aplicados = campo(l.output, "aplicados");
      const rechazos = campo(l.output, "rechazos");
      return [
        {
          tipo: "edicion",
          aplicados: Array.isArray(aplicados) ? aplicados.filter((a): a is string => typeof a === "string") : [],
          rechazos: Array.isArray(rechazos) ? rechazos.length : 0,
        },
      ];
    }
    case "validarFicha": {
      const pasa = campo(l.output, "pasa");
      return [{ tipo: "validacion", pasa: typeof pasa === "boolean" ? pasa : null }];
    }
    default:
      return [];
  }
}

/**
 * Deja solo los hallazgos que citan una página que Hugo de verdad consultó en
 * ese turno, con un dato real y sin repetir. Un dato con otra URL lo escribió
 * de memoria o la inventó: no entra al informe.
 */
export function depurarHallazgos(hallazgos: unknown, paginas: TrabajoMensaje["paginas"]): HallazgoHilo[] {
  if (!Array.isArray(hallazgos)) return [];
  const consultadas = new Set(paginas.map((p) => claveUrl(p.url)).filter((u) => u !== null));
  const vistos = new Set<string>();
  const depurados: HallazgoHilo[] = [];
  for (const h of hallazgos) {
    const dato = texto(campo(h, "dato"));
    const url = texto(campo(h, "url"));
    const clave = url ? claveUrl(url) : null;
    if (!dato || fraseVacia(dato) || !url || !clave || !consultadas.has(clave)) continue;
    const firma = `${dato.toLowerCase()}|${clave}`;
    if (vistos.has(firma)) continue;
    vistos.add(firma);
    depurados.push({ dato, url });
    if (depurados.length === MAX_HALLAZGOS) break;
  }
  return depurados;
}

/**
 * El informe de la investigación con los hallazgos del hilo en su sección.
 * Los turnos siguientes y los ajustes leen ese informe, así lo que Hugo
 * encontró conversando cuenta como fuente igual que lo de la investigación.
 * Una línea que ya está en el informe no se repite.
 */
export function anexarHallazgos(informe: string | null, hallazgos: HallazgoHilo[]): string | null {
  const base = informe?.trim() ?? "";
  const lineas = hallazgos.map((h) => `- ${h.dato} Fuente: ${h.url}`).filter((l) => !base.includes(l));
  if (lineas.length === 0) return informe;
  const inicio = base.indexOf(SECCION_HALLAZGOS_HILO);
  if (inicio === -1) return [base, `${SECCION_HALLAZGOS_HILO}\n${lineas.join("\n")}`].filter(Boolean).join("\n\n");
  // La sección ya existe: las líneas nuevas van al final de ella, antes de la siguiente.
  const siguiente = base.indexOf("\n## ", inicio + SECCION_HALLAZGOS_HILO.length);
  const seccion = `${base.slice(0, siguiente === -1 ? base.length : siguiente).trimEnd()}\n${lineas.join("\n")}`;
  return siguiente === -1 ? seccion : `${seccion}\n\n${base.slice(siguiente).trimStart()}`;
}

/** Los pasos de Hugo como frases para la línea de trabajo del hilo. */
export function frasesDeTrabajo(trabajo: TrabajoMensaje): string[] {
  return trabajo.pasos.map((p) => {
    switch (p.tipo) {
      case "web":
        return `Buscó en internet «${p.consulta}»`;
      case "pagina":
        return `Leyó ${trabajo.paginas.find((x) => claveUrl(x.url) === claveUrl(p.url))?.titulo ?? p.url}`;
      case "biblioteca":
        return `Buscó en la biblioteca «${p.consulta}»`;
      case "referencia":
        return `Leyó en la biblioteca ${p.documento}`;
      case "calculo":
        return `Calculó ${enumerar(p.etiquetas)}`;
      case "edicion": {
        const rechazos = p.rechazos > 0 ? `. El código le devolvió ${p.rechazos} para corregir` : "";
        return p.aplicados.length > 0 ? `Cambió en la ficha ${enumerar(p.aplicados)}${rechazos}` : `Editó la ficha${rechazos}`;
      }
      case "validacion":
        return p.pasa === null
          ? "Pasó la ficha por el validador"
          : p.pasa
            ? "El validador revisó la ficha y la dio por buena"
            : "El validador revisó la ficha y dejó observaciones graves";
    }
  });
}

/** Resumen de una línea: "2 búsquedas en internet y 1 documento de la biblioteca". */
export function resumenTrabajoMensaje(trabajo: TrabajoMensaje): string {
  const contar = (tipos: PasoHugo["tipo"][]) => trabajo.pasos.filter((p) => tipos.includes(p.tipo)).length;
  const web = contar(["web"]);
  const paginas = contar(["pagina"]);
  const biblioteca = contar(["biblioteca", "referencia"]);
  const ediciones = contar(["edicion"]);
  const cuentas = trabajo.pasos.reduce((n, p) => n + (p.tipo === "calculo" ? p.etiquetas.length : 0), 0);
  const partes = [
    web > 0 ? `${web} ${web === 1 ? "búsqueda" : "búsquedas"} en internet` : null,
    paginas > 0 ? `${paginas} ${paginas === 1 ? "página leída" : "páginas leídas"}` : null,
    biblioteca > 0 ? `${biblioteca} ${biblioteca === 1 ? "consulta" : "consultas"} a la biblioteca` : null,
    cuentas > 0 ? `${cuentas} ${cuentas === 1 ? "cuenta" : "cuentas"}` : null,
    ediciones > 0 ? `${ediciones} ${ediciones === 1 ? "edición" : "ediciones"} de la ficha` : null,
    contar(["validacion"]) > 0 ? "validación" : null,
  ].filter((p) => p !== null);
  return partes.length > 0 ? enumerar(partes) : "Contestó con lo que ya tenía";
}
