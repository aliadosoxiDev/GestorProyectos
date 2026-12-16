/**
 * Aplica `fn` a cada elemento con a lo sumo `limite` llamadas a la vez y
 * devuelve los resultados en el orden de entrada. Si una llamada lanza, la
 * promesa falla: quien necesite seguir con el resto debe atrapar el error
 * dentro de `fn`.
 */
export async function enParalelo<T, R>(
  elementos: readonly T[],
  limite: number,
  fn: (elemento: T, indice: number) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < elementos.length) {
      const i = siguiente++;
      resultados[i] = await fn(elementos[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limite, elementos.length)) }, trabajador));
  return resultados;
}

/** Parte una lista en tandas de `tamano` elementos. */
export function enTandas<T>(elementos: readonly T[], tamano: number): T[][] {
  const tandas: T[][] = [];
  for (let i = 0; i < elementos.length; i += tamano) tandas.push(elementos.slice(i, i + tamano));
  return tandas;
}
