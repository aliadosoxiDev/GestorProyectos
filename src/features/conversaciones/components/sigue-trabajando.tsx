import { ThoughtLine } from "@/components/ui/thought-line";

/**
 * Va debajo de lo que Hugo ya escribió mientras el turno no termina: después
 * de escribir puede seguir consultando, editando la ficha o cerrando la
 * respuesta, y sin esta línea el hilo parecía detenido.
 */
export function SigueTrabajando() {
  return (
    <ThoughtLine
      label="Hugo sigue trabajando…"
      working
      fontSize={14}
      className="text-slate-500 dark:text-slate-400"
    />
  );
}
