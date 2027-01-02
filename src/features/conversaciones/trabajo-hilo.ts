import { descripcionBusqueda } from "@/lib/descripcion-busqueda";
import type { PasoHugo, TrabajoMensaje } from "@/db/schema";
import { enumerar } from "@/lib/formato";
import { claveUrl } from "@/lib/url";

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
    case "consultar_inversion_publica":
    case "consultar_unspsc":
    case "consultar_honorarios":
    case "consultar_datos_abiertos":
    case "web_search":
    case "buscar_web": {
      const consulta = descripcionBusqueda(l.toolName, l.input);
      return consulta ? [{ tipo: "web", consulta }] : [];
    }
    case "consultar_acuerdo_marco":
    case "consultar_precios_unitarios": {
      const consulta = descripcionBusqueda(l.toolName, l.input);
      return consulta ? [{ tipo: "precios", consulta }] : [];
    }
    case "leer_pagina": {
      const url = texto(campo(l.input, "url"));
      return url ? [{ tipo: "pagina", url }] : [];
    }
    case "buscarHilos": {
      const consulta = texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "hilos", consulta }] : [];
    }
    case "buscarEnReferencia": {
      const consulta = texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "biblioteca", consulta }] : [];
    }
    case "buscarCatalogoDnp": {
      const consulta = texto(campo(l.input, "texto"));
      return consulta ? [{ tipo: "biblioteca", consulta: `${consulta} (catálogo del DNP)` }] : [];
    }
    case "leerReferencia": {
      const documento = texto(campo(l.output, "titulo")) ?? texto(campo(l.input, "documento"));
      return documento ? [{ tipo: "referencia", documento }] : [];
    }
    case "comparar_precios": {
      const concepto = texto(campo(l.input, "concepto"));
      return concepto ? [{ tipo: "calculo", etiquetas: ["Precios de " + concepto] }] : [];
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
    case "leerArchivoDelChat": {
      const documento = texto(campo(l.output, "archivo")) ?? texto(campo(l.input, "archivo"));
      return documento ? [{ tipo: "expediente", documento }] : [];
    }
    case "leerDocumentoExpediente": {
      const documento = texto(campo(l.output, "documento")) ?? texto(campo(l.input, "documento"));
      return documento ? [{ tipo: "expediente", documento }] : [];
    }
    case "buscarEnExpediente": {
      const consulta = texto(campo(l.input, "consulta"));
      return consulta ? [{ tipo: "busquedaExpediente", consulta }] : [];
    }
    case "cruzarTablasExpediente": {
      const [a, b] = [campo(campo(l.input, "a"), "documento"), campo(campo(l.input, "b"), "documento")].map(texto);
      return a && b ? [{ tipo: "cruce", a, b }] : [];
    }
    case "calcularTablasExpediente":
    case "leerTablasExpediente": {
      const encabezado = texto(campo(l.input, "encabezado"));
      return encabezado ? [{ tipo: "busquedaExpediente", consulta: encabezado }] : [];
    }
    case "ejecutarCodigo": {
      const proposito = texto(campo(l.input, "proposito"));
      const codigo = texto(campo(l.input, "codigo"));
      const ok = l.output === undefined ? null : !campo(l.output, "error");
      return proposito && codigo ? [{ tipo: "codigo", proposito, codigo, ok }] : [];
    }
    case "leerCronograma": {
      const documento = texto(campo(l.input, "documento"));
      return documento ? [{ tipo: "expediente", documento }] : [];
    }
    case "cambiarCronograma": {
      const proposito = texto(campo(l.input, "proposito"));
      return proposito ? [{ tipo: "calculo", etiquetas: [proposito.slice(0, 160)] }] : [];
    }
    case "cotizarSimulador":
      return [{ tipo: "calculo", etiquetas: ["Cotización en el simulador de dotaciones escolares"] }];
    case "revisarDrive":
      return [{ tipo: "drive", archivo: texto(campo(l.input, "archivo")) }];
    case "queFalta": {
      const pendientes = campo(l.output, "pendientes");
      return [{ tipo: "pendientes", cuantos: Array.isArray(pendientes) ? pendientes.length : null }];
    }
    default:
      return [];
  }
}

/** Los pasos de Hugo como frases para la línea de trabajo del hilo. */
export function frasesDeTrabajo(trabajo: TrabajoMensaje): string[] {
  return trabajo.pasos.map((p) => {
    switch (p.tipo) {
      case "web":
        return `Buscó en internet «${p.consulta}»`;
      case "precios":
        return `Consultó precios en «${p.consulta}»`;
      case "pagina":
        return `Leyó ${trabajo.paginas.find((x) => claveUrl(x.url) === claveUrl(p.url))?.titulo ?? p.url}`;
      case "hilos":
        return `Buscó en otros chats «${p.consulta}»`;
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
      case "expediente":
        return `Leyó del expediente ${p.documento}`;
      case "busquedaExpediente":
        return `Buscó en el expediente «${p.consulta}»`;
      case "codigo":
        return p.ok === false ? `Código con error: ${p.proposito}` : `Código: ${p.proposito}`;
      case "drive":
        return p.archivo ? `Buscó en la carpeta de Drive «${p.archivo}»` : "Revisó la carpeta de Drive";
      case "cruce":
        return `Cruzó ${p.a} con ${p.b}`;
      case "pendientes":
        return p.cuantos === null
          ? "Revisó qué le falta al proyecto"
          : p.cuantos === 0
            ? "Revisó qué le falta al proyecto. No queda nada pendiente"
            : `Revisó qué le falta al proyecto. ${p.cuantos === 1 ? "Queda un pendiente" : `Quedan ${p.cuantos} pendientes`}`;
    }
  });
}

/** Resumen de una línea: "2 búsquedas en internet y 1 documento de la biblioteca". */
export function resumenTrabajoMensaje(trabajo: TrabajoMensaje): string {
  const contar = (tipos: PasoHugo["tipo"][]) => trabajo.pasos.filter((p) => tipos.includes(p.tipo)).length;
  const web = contar(["web"]);
  const precios = contar(["precios"]);
  const paginas = contar(["pagina"]);
  const hilos = contar(["hilos"]);
  const biblioteca = contar(["biblioteca", "referencia"]);
  const ediciones = contar(["edicion"]);
  const expediente = contar(["expediente"]);
  const enExpediente = contar(["busquedaExpediente"]);
  const cuentas = trabajo.pasos.reduce((n, p) => n + (p.tipo === "calculo" ? p.etiquetas.length : 0), 0);
  const partes = [
    expediente > 0 ? `${expediente} ${expediente === 1 ? "documento leído" : "documentos leídos"} del expediente` : null,
    enExpediente > 0 ? `${enExpediente} ${enExpediente === 1 ? "búsqueda" : "búsquedas"} en el expediente` : null,
    web > 0 ? `${web} ${web === 1 ? "búsqueda" : "búsquedas"} en internet` : null,
    precios > 0 ? `${precios} ${precios === 1 ? "consulta" : "consultas"} de precios` : null,
    paginas > 0 ? `${paginas} ${paginas === 1 ? "página leída" : "páginas leídas"}` : null,
    hilos > 0 ? `${hilos} ${hilos === 1 ? "búsqueda" : "búsquedas"} en otros chats` : null,
    biblioteca > 0 ? `${biblioteca} ${biblioteca === 1 ? "consulta" : "consultas"} a la biblioteca` : null,
    cuentas > 0 ? `${cuentas} ${cuentas === 1 ? "cuenta" : "cuentas"}` : null,
    ediciones > 0 ? `${ediciones} ${ediciones === 1 ? "edición" : "ediciones"} de la ficha` : null,
    contar(["codigo"]) > 0 ? `${contar(["codigo"])} ${contar(["codigo"]) === 1 ? "ejecución" : "ejecuciones"} de código` : null,
    contar(["cruce"]) > 0 ? "cruce de cuadros" : null,
    contar(["drive"]) > 0 ? "revisión de Drive" : null,
    contar(["validacion"]) > 0 ? "validación" : null,
    contar(["pendientes"]) > 0 ? "revisión de lo pendiente" : null,
  ].filter((p) => p !== null);
  return partes.length > 0 ? enumerar(partes) : "Contestó con lo que ya tenía";
}
