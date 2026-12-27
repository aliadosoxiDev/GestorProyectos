import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { listarCatalogoDnp } from "../data/listar-catalogo-dnp";
import type { LineaInversion } from "@/db/schema";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { esDeSectores, sectoresDeLinea } from "@/features/catalogos/sectores-linea";
import { buscarProductos } from "../domain/buscar-producto-dnp";

/** Cuántos productos recibe Hugo por búsqueda. */
const MAX_RESULTADOS = 10;
/** Cuántos indicadores de cada uno: los productos de obra traen decenas. El principal va siempre. */
const MAX_INDICADORES = 6;

/** Cuántos de la línea del proyecto van siempre, aunque otros se parezcan más a las palabras. */
const DE_LA_LINEA = 5;

/** La búsqueda de productos de la MGA en el catálogo del DNP, para que Hugo elija el código. Con la línea de la ficha, primero los de sus programas. */
export const herramientaCatalogoDnp = (linea: LineaInversion | null) => ({
  buscarCatalogoDnp: tool({
    description:
      "Busca en el catálogo de productos de la MGA del DNP por palabras o por el comienzo del código (los cuatro primeros dígitos son el programa). Devuelve el código, el nombre, la descripción, el programa y los indicadores de cada producto. " +
      "El catálogo nombra lo que recibe la población o la entidad, no cada bien que se compra: busca \"banco de maquinaria\" o \"atención de emergencias\", no \"motoniveladora\". La biblioteca de referencia no trae este catálogo.",
    inputSchema: z.object({ texto: z.string().min(2).max(200).describe("Dos a seis palabras de lo que se entrega, o el comienzo del código.") }),
    execute: async ({ texto }) => {
      const catalogo = await listarCatalogoDnp();
      const sectores = sectoresDeLinea(linea);
      const deLaLinea = linea ? buscarProductos(catalogo.filter((p) => esDeSectores(p.codigo, sectores)), texto, DE_LA_LINEA) : [];
      const productos = [...new Set([...deLaLinea, ...buscarProductos(catalogo, texto, MAX_RESULTADOS)])].slice(0, MAX_RESULTADOS);
      if (productos.length === 0) return { productos: [], aviso: "Sin coincidencias. Prueba con otras palabras antes de decir que el catálogo no tiene el producto." };
      return {
        ...(linea && deLaLinea.length === 0 && {
          aviso: `Ninguno es de la línea del proyecto, ${NOMBRES_LINEA_INVERSION[linea]}. Busca por el comienzo del código: ${sectores.flatMap((s) => s.programas).join(" o ")}.`,
        }),
        productos: productos.map((p) => ({
          ...p,
          ...(linea && { deLaLinea: esDeSectores(p.codigo, sectores) }),
          indicadores: p.indicadores.toSorted((a, b) => Number(b.principal) - Number(a.principal)).slice(0, MAX_INDICADORES),
        })),
      };
    },
  }),
});
