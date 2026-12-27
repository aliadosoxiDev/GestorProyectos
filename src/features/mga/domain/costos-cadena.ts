/**
 * Lo que cuesta cada producto de la cadena de valor. Lo calcula
 * `costosDeCadena` (`features/presupuesto/domain/costos-cadena.ts`) con el
 * modelo y el presupuesto, y no se guarda.
 */

/** Un costo que pone el presupuesto, transversal o el AIU de la obra del producto, como la actividad que es en la MGA. `costo` es null si le faltan cifras. */
export type ActividadTransversal = { clave: "aiu" | "gerencia" | "interventoria" | "polizas" | "fiducia" | "contingente" | "gmf"; nombre: string; costo: number | null };

/** El costo de un producto: su componente del presupuesto, el AIU si es obra y, en el principal, los transversales. */
export type CostoProducto = { transversales: ActividadTransversal[]; costo: number | null };

export type CostosCadena = {
  /** El producto que lleva los costos transversales. Null si ninguno tiene componente ni lo eligió el equipo. */
  principalId: string | null;
  /** Por id de producto. */
  productos: Record<string, CostoProducto>;
  /** El total del presupuesto. Null si le faltan cifras. */
  total: number | null;
  /** Lo que falta por poner en algún producto, en palabras: un componente sin producto, por ejemplo. */
  sinUbicar: string[];
};
