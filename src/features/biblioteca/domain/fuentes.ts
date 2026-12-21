import { CONFIG_FUENTES_ART, FUENTES_ART } from "./anexos-art";

export const DNP = "dnp-mga";
export const FUENTES = [...FUENTES_ART, DNP] as const;
export type Fuente = (typeof FUENTES)[number];
export const CONFIG_FUENTES = {
  ...CONFIG_FUENTES_ART,
  [DNP]: {
    nombre: "Catálogos MGA del DNP",
    urlPagina: "https://www.dnp.gov.co/LaEntidad_/subdireccion-general-inversiones-seguimiento-evaluacion/direccion-proyectos-informacion-para-inversion-publica/Paginas/catalagos.aspx",
  },
};

const CATALOGOS = [
  { slug: "dnp-productos", archivo: "catalogo_de_productos.xlsx", titulo: "Catálogo de productos de la MGA", descripcion: "Productos e indicadores por sector y programa." },
  { slug: "dnp-complementarios", archivo: "Catalogos_complementarios_MGA_Web.xlsx", titulo: "Catálogos complementarios de la MGA Web", descripcion: "Insumos, ingresos, beneficios y depreciación de activos." },
] as const;

/** SharePoint codifica los dos puntos y abre el visor con Web=1. */
export function enlacesDnp(html: string) {
  const enlaces = new Map<string, string>();
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)) {
    const url = URL.parse(href.replace(/&#(?:58|x3a);/gi, ":"), CONFIG_FUENTES[DNP].urlPagina);
    if (!url || url.origin !== "https://colaboracion.dnp.gov.co" || url.username || url.password) continue;
    enlaces.set(url.pathname.split("/").pop()?.toLowerCase() ?? "", url.origin + url.pathname);
  }
  return CATALOGOS.map((catalogo) => {
    const url = enlaces.get(catalogo.archivo.toLowerCase());
    if (!url) throw new Error(`El DNP no enlaza ${catalogo.archivo}. Se conserva la versión anterior.`);
    return { ...catalogo, url };
  });
}
