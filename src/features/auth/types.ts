/** Estado devuelto por las Server Actions de acceso (`src/features/auth/actions.ts`). */
export type EstadoAcceso = {
  errores?: Record<string, string[] | undefined>;
  mensaje?: string;
  exito?: string;
} | null;
