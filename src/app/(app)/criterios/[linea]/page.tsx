import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";
import { ThoughtLine } from "@/components/ui/thought-line";
import { detenerLectura } from "@/features/criterios/actions";
import { EditorCriterios } from "@/features/criterios/components/editor-criterios";
import { PropuestaPendiente } from "@/features/criterios/components/propuesta-pendiente";
import { RefrescarMientras } from "@/features/criterios/components/refrescar-mientras";
import { hrefCriterios, lineaSchema } from "@/features/criterios/schemas";
import { prepararCriteriosLinea } from "@/features/criterios/server/pantalla";
import { requireUser } from "@/lib/auth";
import { formatoFechaCorta } from "@/lib/formato";

async function Contenido({ params }: { params: PageProps<"/criterios/[linea]">["params"] }) {
  const usuario = await requireUser();
  const linea = lineaSchema.safeParse((await params).linea);
  if (!linea.success) notFound();
  const datos = await prepararCriteriosLinea(linea.data);

  return (
    <>
      <RefrescarMientras activo={Boolean(datos.enCurso)} />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{datos.nombre}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {datos.vigente
            ? `Criterios vigentes, actualizados el ${formatoFechaCorta(datos.vigente.actualizado)}.`
            : "Esta línea todavía no tiene criterios aprobados."}
        </p>
      </div>

      {datos.enCurso && (
        <div className="flex items-start gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 dark:border-white/10 dark:bg-[#0d0e12]">
          <OrbeHugo className="mt-0.5 size-6" />
          <div className="min-w-0 flex-1 space-y-1">
            <ThoughtLine
              label={`Hugo está leyendo ${datos.enCurso.tituloDocumento}…`}
              working
              glyph="none"
              showTimer={false}
              collapsible={false}
              fontSize={14}
              className="text-slate-900 dark:text-slate-100"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Puede tardar unos minutos. Cuando termine, su propuesta aparece aquí para revisarla.
            </p>
          </div>
          {usuario.admin && <BotonDetener detener={detenerLectura.bind(null, datos.enCurso.id)} />}
        </div>
      )}

      {datos.pendiente && (
        <PropuestaPendiente
          key={datos.pendiente.id}
          propuesta={datos.pendiente}
          linea={linea.data}
          admin={usuario.admin}
          desactualizada={datos.pendiente.desactualizada}
        />
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#121824]">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Criterios vigentes</h2>
        <EditorCriterios
          key={datos.vigente?.revision ?? 0}
          linea={linea.data}
          revision={datos.vigente?.revision ?? 0}
          contenido={datos.vigente?.contenido ?? null}
          admin={usuario.admin}
        />
        {datos.fuentes.length > 0 && (
          <div className="space-y-1.5 border-t border-slate-100 pt-4 dark:border-white/10">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Aprendido de</p>
            <ul className="flex flex-wrap gap-1.5">
              {datos.fuentes.map((f) => (
                <li key={f.id}>
                  {f.enBiblioteca ? (
                    <Link
                      href={`/biblioteca/${encodeURIComponent(f.id)}`}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200"
                    >
                      {f.titulo}
                    </Link>
                  ) : (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-white/10">{f.titulo}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {datos.historial.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Propuestas anteriores</h2>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#121824]">
            {datos.historial.map((p) => (
              <li key={p.id} className="space-y-0.5 px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-3">
                  <span className="font-medium text-slate-800 dark:text-slate-100">{p.tituloDocumento}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{p.estado}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{formatoFechaCorta(p.fecha)}</span>
                </div>
                {p.nota && <p className="text-xs text-slate-500 dark:text-slate-400">{p.nota}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Cargando() {
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Cargando criterios</span>
      <Skeleton className="h-8 w-80 max-w-full" />
      <PanelCarga className="p-5">
        <Lineas anchos={["40%", "92%", "86%", "74%", "90%", "60%"]} />
      </PanelCarga>
    </div>
  );
}

export default function CriteriosLineaPage({ params }: PageProps<"/criterios/[linea]">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <Link
        href={hrefCriterios()}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeftIcon size={15} />
        <span>Volver a criterios</span>
      </Link>
      <Suspense fallback={<Cargando />}>
        <Contenido params={params} />
      </Suspense>
    </div>
  );
}
