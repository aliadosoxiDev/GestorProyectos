/** Sin el corrector de tildes, que es un modelo de pago. */
export const restituirTildes = async <T>(valor: T) => ({ valor, sinCorregir: false });
