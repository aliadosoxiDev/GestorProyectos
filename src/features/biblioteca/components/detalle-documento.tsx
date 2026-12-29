import {
  ArrowLeftIcon,
  BotIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FolderCheckIcon,
  HandshakeIcon,
  LayersIcon,
  MilestoneIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { EstadoTexto } from "@/db/schema";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import type { Bloque } from "@/lib/bloques-de-texto";
import { hrefBiblioteca, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";
import { AccionesDocumento, RefrescarMientrasProcesa } from "./acciones-biblioteca";
import { VisorDocumento } from "./visor-documento";

/**
 * Página de detalle de un documento de la biblioteca: muestra dónde aplica
 * (modalidad, opción, fase y entregables), quién lo lee, descarga y visor.
 */
export function DetalleDocumento({
  archivo,
  bloques,
  filtro,
  pagina,
  admin,
  acciones,
}: {
  archivo: ArchivoBiblioteca;
  bloques: Bloque[];
  filtro: FiltroBiblioteca;
  /** Dónde abrir el visor. */
  pagina?: number;
  /** Puede editar y retirar los archivos subidos desde la app. */
  admin: boolean;
  /** Acciones de otras features sobre el documento (como pedir a Hugo que aprenda de él). */
  acciones?: ReactNode;
}) {
  const procesandoHugo = archivo.subido?.estado === null;
  const aviso = archivo.subido && archivo.subido.estado !== null ? AVISO_ESTADO[archivo.subido.estado] : null;
  // Uno dañado se retira y se sube otra vez: no vale la pena revisar su ubicación.
  const ubicacionProvisional =
    archivo.subido?.ubicacionPendiente && archivo.subido.estado !== null && archivo.subido.estado !== "danado";
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <RefrescarMientrasProcesa pendientes={archivo.subido && archivo.subido.estado === null ? 1 : 0} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={hrefBiblioteca(filtro)}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeftIcon size={15} />
          <span>Volver a la biblioteca</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {archivo.sincronizacion && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                archivo.sincronizacion.retirado
                  ? "bg-amber-100/80 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                  : "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
              }`}
            >
              {archivo.sincronizacion.retirado ? "Retirado de la fuente" : archivo.sincronizacion.fuente === "dnp-mga" ? "Sincronizado con el DNP" : "Sincronizado con la ART"}
            </span>
          )}
          <span className="rounded-full bg-slate-200/70 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {archivo.origenNombre}
          </span>
          <span className="rounded-full bg-slate-200/70 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {archivo.categoriaNombre}
          </span>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#121824]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-slate-50 ring-1 ring-slate-200/80 dark:bg-white/5 dark:ring-white/10">
              <IconoDocumento nombre={archivo.archivo} className="size-9" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100">{archivo.titulo}</h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{archivo.descripcion}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-200">{archivo.formato}</span>
                {archivo.proyecto && <span>Proyecto {archivo.proyecto}</span>}
                {archivo.bpin && <span>BPIN {archivo.bpin}</span>}
                {archivo.version && <span>Versión {archivo.version}</span>}
                <span className="truncate" title={archivo.archivo}>
                  {archivo.archivo}
                </span>
                {archivo.sincronizacion?.origenUrl && (
                  <a
                    href={archivo.sincronizacion.origenUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-400"
                  >
                    <span>Fuente oficial</span>
                    <ExternalLinkIcon size={11} />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {acciones}
            {admin && archivo.subido && <AccionesDocumento archivo={archivo} filtro={filtro} />}
            <Button
              variant="outline"
              size="sm"
              render={<a href={`/api/referencia/${archivo.id}/vista?v=${archivo.versionVista}`} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              <ExternalLinkIcon />
              Abrir aparte
            </Button>
            <Button size="sm" render={<a href={`/api/referencia/${archivo.id}`} />} nativeButton={false}>
              <DownloadIcon />
              Descargar {archivo.extension}
            </Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-white/10">
          <DatoAplicacion
            icono={<LayersIcon size={13} />}
            etiqueta="Modalidades"
            valor={archivo.modalidades.length > 0 ? archivo.modalidades.join(", ") : "Todas las modalidades"}
          />
          <DatoAplicacion
            icono={<HandshakeIcon size={13} />}
            etiqueta="Opciones de vinculación"
            valor={archivo.opciones.length > 0 ? archivo.opciones.join(", ") : "Fiducia y Convenio"}
          />
          <DatoAplicacion
            icono={<MilestoneIcon size={13} />}
            etiqueta="Fases"
            valor={archivo.fases.length > 0 ? archivo.fases.join(", ") : "Prefactibilidad y Factibilidad"}
          />
          <DatoAplicacion
            icono={<FolderCheckIcon size={13} />}
            etiqueta="Se usa en el expediente"
            valor={
              archivo.entregables.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {archivo.entregables.map((e) => (
                    <span
                      key={e}
                      className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/20"
                    >
                      {e}
                    </span>
                  ))}
                </div>
              ) : (
                "Consulta general"
              )
            }
          />
          <DatoAplicacion
            icono={<BotIcon size={13} />}
            etiqueta="Lo leen en la plataforma"
            valor={
              <div className="flex flex-wrap items-center gap-1.5">
                {archivo.lectores.map((l) =>
                  l === "Hugo" ? (
                    <span
                      key={l}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 shadow-2xs dark:border-white/15 dark:bg-[#151923] dark:text-slate-100"
                    >
                      <OrbeHugo className="size-3.5" />
                      <span>{l}</span>
                    </span>
                  ) : (
                    <span
                      key={l}
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200"
                    >
                      {l}
                    </span>
                  ),
                )}
              </div>
            }
          />
        </div>
      </section>

      {procesandoHugo && (
        <div className="relative isolate overflow-hidden rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.06)] dark:border-white/10 dark:bg-[#0d0e12]">
          <HaloHugo className="opacity-35 dark:opacity-75" />
          <div className="flex items-start gap-3">
            <OrbeHugo className="mt-0.5 size-6" />
            <div className="min-w-0 flex-1 space-y-1">
              <ThoughtLine
                label="Hugo está leyendo el archivo para ubicarlo en la biblioteca…"
                working
                glyph="none"
                showTimer={false}
                collapsible={false}
                fontSize={14}
                className="text-slate-900 dark:text-slate-100"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                En unos segundos quedará listo con título, categoría y alcance.
              </p>
            </div>
          </div>
        </div>
      )}

      {(aviso || ubicacionProvisional) && (
        <div className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20">
          <OrbeHugo className="mt-0.5 size-5" />
          <div className="min-w-0 flex-1 space-y-1.5">
            {aviso && <p>{aviso}</p>}
            {ubicacionProvisional && (
              <p>
                Hugo no alcanzó a ubicarlo, así que el título, la categoría y dónde aplica son provisionales.{" "}
                {admin ? "Revísalos con Editar." : "Pídele a quien administra la biblioteca que los revise."}
              </p>
            )}
          </div>
        </div>
      )}

      <VisorDocumento key={`${archivo.id}-${pagina}`} archivo={archivo} bloques={bloques} pagina={pagina} />
    </div>
  );
}

/** Qué pasa con un archivo subido cuyo texto Hugo no tiene. Con texto no hay aviso. */
const AVISO_ESTADO: Record<EstadoTexto, string | null> = {
  texto: null,
  sin_texto: "El archivo no trae texto (parece escaneado), así que Hugo no lo puede consultar. Súbelo en una versión digital.",
  no_legible: "Hugo no lee este formato. Súbelo como PDF, Word, Excel o texto.",
  danado: "El archivo no se pudo abrir. Revisa que no esté dañado o protegido con contraseña y vuelve a subirlo.",
};

function DatoAplicacion({ icono, etiqueta, valor }: { icono: ReactNode; etiqueta: string; valor: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {icono}
        <span>{etiqueta}</span>
      </div>
      <div className="text-xs font-medium text-slate-800 dark:text-slate-100">{valor}</div>
    </div>
  );
}
