import type { TrozoExtracto } from "@/lib/extracto";

/** Un extracto del texto con lo buscado en negrita. */
export function ExtractoMarcado({ trozos }: { trozos: readonly TrozoExtracto[] }) {
  return trozos.map((t, i) =>
    t.coincide ? <mark key={i} className="bg-transparent font-semibold text-slate-900 dark:text-slate-100">{t.texto}</mark> : t.texto,
  );
}
