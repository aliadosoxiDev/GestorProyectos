import type { PasoAgente } from "@/db/schema";

/** El código que Hugo corrió para contestar, plegado, para revisar de dónde sale una cifra. */
export function CodigoHugo({ pasos }: { pasos: readonly PasoAgente[] | undefined }) {
  return pasos?.map((p, i) =>
    p.tipo === "codigo" ? (
      <details key={i} className="text-sm text-slate-500 dark:text-slate-400">
        <summary className="cursor-pointer">Ver código: {p.proposito}</summary>
        <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-slate-100 p-3 text-xs text-slate-800 dark:bg-slate-900 dark:text-slate-200">
          <code>{p.codigo}</code>
        </pre>
      </details>
    ) : null,
  );
}
