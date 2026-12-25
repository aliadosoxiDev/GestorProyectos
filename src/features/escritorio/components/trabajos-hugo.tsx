import Link from "next/link";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { detenerCertificados } from "@/features/certificados/actions";
import { detenerEvaluacion } from "@/features/evaluaciones/actions";
import { detenerFormatos } from "@/features/formatos/actions";
import { detenerFormulacion } from "@/features/formulacion/actions";
import { cancelarIdea } from "@/features/ideacion/actions";
import { detenerArmado } from "@/features/presupuesto/actions";
import type { TrabajoHugo } from "../domain/trabajos";

/** La acción que detiene un trabajo es la de su feature, la misma del botón de su panel. */
function accionDetener({ tipo, id }: TrabajoHugo) {
  switch (tipo) {
    case "idea":
      return cancelarIdea.bind(null, { ideacionId: id });
    case "formatos":
      return detenerFormatos.bind(null, id);
    case "certificados":
      return detenerCertificados.bind(null, id);
    case "presupuesto":
      return detenerArmado.bind(null, id);
    case "evaluacion":
      return detenerEvaluacion.bind(null, id);
    case "documento":
      return detenerFormulacion.bind(null, id);
  }
}

/** Todo lo que Hugo tiene en marcha en el proyecto, cada cosa con su Detener. Si no hay nada, no se ve. */
export function TrabajosHugo({ trabajos }: { trabajos: TrabajoHugo[] }) {
  if (trabajos.length === 0) return null;
  return (
    <section aria-labelledby="trabajos-hugo" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/15 dark:bg-[#121824]">
      <AutoRefresco activo />
      <h2 id="trabajos-hugo" className="flex items-center gap-x-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <OrbeHugo className="size-5 shrink-0" />
        Hugo está trabajando en
      </h2>
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
        {trabajos.map((t) => (
          <li key={t.tipo} className="flex items-center justify-between gap-x-4 py-2.5 last:pb-0">
            <div className="min-w-0">
              <Link href={t.href} className="text-sm font-medium text-slate-900 underline-offset-2 hover:underline dark:text-slate-100">
                {t.titulo}
              </Link>
              <p className="text-[13px] leading-snug text-slate-600 dark:text-slate-300">{t.detalle}</p>
            </div>
            <BotonDetener detener={accionDetener(t)} que={t.titulo} />
          </li>
        ))}
      </ul>
    </section>
  );
}
