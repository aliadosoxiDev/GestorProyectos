type ConFecha = { fecha: string | null; subido: { estado: unknown } | null };

/**
 * Los últimos archivos agregados o actualizados. Van primero los que Hugo
 * todavía está ubicando, para que quien acaba de subir uno lo vea avanzar.
 */
export function archivosRecientes<T extends ConFecha>(archivos: readonly T[], cantidad: number): T[] {
  const ubicando = (a: T) => (a.subido?.estado === null ? 0 : 1);
  return [...archivos]
    .sort((a, b) => ubicando(a) - ubicando(b) || (b.fecha ?? "").localeCompare(a.fecha ?? ""))
    .slice(0, cantidad);
}
