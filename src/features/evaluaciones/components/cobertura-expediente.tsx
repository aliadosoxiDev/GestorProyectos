import type { EvaluacionDetalle } from "../types";

const etiquetas = {
  lotes: "Texto enviado por lotes, selección para el dictamen",
  recortado: "Texto recortado",
  omitido: "Fuera del límite",
  sin_texto: "Sin texto legible",
  texto: "Texto extraído sin recorte adicional",
  archivo: "Archivo original",
  referencia: "Referencia de biblioteca",
};

export function CoberturaExpediente({ versiones }: Pick<EvaluacionDetalle, "versiones">) {
  const grupos = Object.entries(etiquetas).map(([estado, etiqueta]) => ({
    estado, etiqueta, filas: versiones.filter((v) => v.cobertura === estado),
  })).filter((grupo) => grupo.filas.length);
  if (!grupos.length) return null;
  const lotes = versiones.filter((v) => v.cobertura === "lotes").length;
  const parciales = versiones.filter((v) => v.cobertura === "recortado").length;
  const sinContenido = versiones.filter((v) => v.cobertura === "omitido" || v.cobertura === "sin_texto").length;
  const soportes = versiones.filter((v) => v.cobertura && v.cobertura !== "referencia").length;
  return (
    <details className="rounded-xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-medium">
        Cobertura del expediente
        <span className="ml-2 text-muted-foreground">{soportes - sinContenido} de {soportes} soportes con contenido enviado</span>
        {lotes > 0 && <span className="mt-1 block text-muted-foreground">Hugo revisó por lotes el texto extraído de {lotes} archivos. El dictamen usa fragmentos seleccionados.</span>}
        {(parciales > 0 || sinContenido > 0) && (
          <span className="mt-1 block text-amber-700 dark:text-amber-400">
            Con recortes ({parciales}), sin contenido ({sinContenido}). Revisa estos archivos antes de solicitar soportes.
          </span>
        )}
      </summary>
      <p className="my-3 text-muted-foreground">
        Cobertura de la lectura previa y de la primera corrida. El texto extraído puede resumir tablas u omitir elementos del original.
      </p>
      {grupos.map(({ estado, etiqueta, filas }) => (
        <details key={estado} className="border-t py-2">
          <summary className="cursor-pointer">{etiqueta} ({filas.length})</summary>
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto pl-4 text-muted-foreground">
            {filas.map((v) => <li className="break-words" key={v.versionId}>{v.nombre} (v{v.version.numero})</li>)}
          </ul>
        </details>
      ))}
    </details>
  );
}
