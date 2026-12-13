const PESOS = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

/** Un valor en pesos colombianos sin decimales: "$ 1.200.000". */
export const pesos = (valor: number) => PESOS.format(Math.round(valor));

/** Una fracción como porcentaje: 0.1 es "10 %". */
export const porcentaje = (fraccion: number) => `${(fraccion * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;
