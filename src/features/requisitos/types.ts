import type { listarCatalogo } from "./data/listar-catalogo";

/** Un requisito tal como lo muestra la pantalla del catálogo. */
export type RequisitoCatalogo = Awaited<ReturnType<typeof listarCatalogo>>[number];
