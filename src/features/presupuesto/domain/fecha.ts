/** La fecha de hoy en Colombia (AAAA-MM-DD), para las consultas de precios y las ediciones. */
export const hoyEnColombia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
