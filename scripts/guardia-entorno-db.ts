/**
 * Reglas para operar sobre una base de datos según su entorno. Pura, para
 * poder probarla; la usa `scripts/con-entorno.ts`.
 *
 * - Cada archivo de entorno declara `DB_ENVIRONMENT` (development, staging o
 *   production). Sin la etiqueta no se ejecuta nada.
 * - Los comandos genéricos (`db:migrate`, `db:studio`, `db:seed`) se niegan a
 *   tocar producción.
 * - Los comandos `:prod` exigen que el archivo diga production y una
 *   confirmación efímera: `CONFIRMAR_PRODUCCION=si pnpm db:migrate:prod`.
 */

export const ENTORNOS = ["development", "staging", "production"] as const;
export const DESTINOS = ["no-produccion", "produccion"] as const;

export type Destino = (typeof DESTINOS)[number];

export function validarOperacion({
  destino,
  entorno,
  confirmacion,
}: {
  destino: string | undefined;
  entorno: string | undefined;
  confirmacion: string | undefined;
}): string | null {
  if (!DESTINOS.includes(destino as Destino)) {
    return `Destino inválido: ${destino}. Usa no-produccion o produccion.`;
  }
  if (!ENTORNOS.includes(entorno as (typeof ENTORNOS)[number])) {
    return "DB_ENVIRONMENT debe ser development, staging o production en el archivo de entorno.";
  }
  if (destino === "no-produccion" && entorno === "production") {
    return "Rechazado: este comando no puede ejecutarse contra producción. Usa la variante :prod.";
  }
  if (destino === "produccion" && entorno !== "production") {
    return `Rechazado: el comando :prod recibió DB_ENVIRONMENT=${entorno}.`;
  }
  if (destino === "produccion" && confirmacion !== "si") {
    return "Operación de producción rechazada. Ejecútala con CONFIRMAR_PRODUCCION=si solo para esta vez.";
  }
  return null;
}
