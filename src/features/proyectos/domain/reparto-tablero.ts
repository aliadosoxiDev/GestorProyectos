/** Cuánto ancho lleva una columna del tablero: solo el de su encabezado, una parte o dos. */
export type Ancho = "encabezado" | 1 | 2;

/** Con menos tarjetas, una sola fila de ellas ya se lee de una mirada. */
const MIN_PARA_DOBLE = 3;

/**
 * Reparte el ancho según cuántos proyectos hay en cada columna de trabajo y en
 * la de cierre. Las vacías ceden el suyo y, si alcanza, la de trabajo con más
 * proyectos lleva doble. `partes` es en cuántas se puede partir el ancho sin
 * que las tarjetas queden angostas.
 */
export function repartirAncho(trabajo: readonly number[], cierre: number, partes: number): Ancho[] {
  const cuentas = [...trabajo, cierre];
  const llenas = cuentas.filter((n) => n > 0).length;
  const mayor = Math.max(...trabajo);
  const doble = llenas < cuentas.length && llenas + 1 <= partes && mayor >= MIN_PARA_DOBLE ? trabajo.indexOf(mayor) : -1;
  return cuentas.map((n, i) => (n === 0 ? "encabezado" : i === doble ? 2 : 1));
}
