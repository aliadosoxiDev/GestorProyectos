/** Instructivos que traen las carpetas exportadas (LEER.txt, README.md): no son soporte del proyecto. */
const INSTRUCTIVO = /^(leer|leeme|readme|read me)(\s*\(\d+\))?\.(txt|md)$/i;

/**
 * Archivos que se omiten sin avisar al subir una carpeta: los de sistema
 * (.DS_Store, bloqueos de Office) y los instructivos de las carpetas.
 */
export function esDeSistema(nombre: string) {
  return (
    nombre.startsWith(".") ||
    nombre.startsWith("~$") ||
    nombre === "Thumbs.db" ||
    nombre === "desktop.ini" ||
    INSTRUCTIVO.test(nombre.trim())
  );
}
