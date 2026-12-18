import { AlertCircle, CheckCircle2, CircleDashed, Clock, Download, Loader2, PencilLine } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { CLASE_TARJETA_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import type { CertificadoListado } from "../data/listar-certificados";
import type { TipoCertificado } from "../domain/catalogo";
import { certificadosEnProceso } from "../domain/estados";
import { RedactarCertificados, RehacerCertificado } from "./redactar-certificados";

type Fila = { tipo: TipoCertificado; certificado: CertificadoListado | null };

const LINK_DESCARGA =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/**
 * Los certificados que la entidad territorial debe firmar, redactados por Hugo
 * con lo que hay en el expediente. Cada uno se descarga en Word, con su anexo
 * en Excel si lo lleva, y muestra lo que la entidad debe completar.
 */
export function PanelCertificados({
  proyectoId,
  tipos,
  motivo,
  certificados,
  tieneDocumentos,
}: {
  proyectoId: string;
  tipos: readonly TipoCertificado[];
  motivo: string | null;
  certificados: CertificadoListado[];
  tieneDocumentos: boolean;
}) {
  if (motivo) return <Aviso>{motivo}</Aviso>;

  const filas: Fila[] = tipos.map((tipo) => ({ tipo, certificado: certificados.find((c) => c.tipo === tipo.id) ?? null }));
  const activo = certificadosEnProceso(certificados);
  const redactando = filas.filter((f) => f.certificado?.estado === "redactando");
  const total = filas.length;
  const listos = filas.filter((f) => f.certificado?.estado === "listo").length;
  const terminados = filas.filter((f) => f.certificado?.estado === "listo" || f.certificado?.estado === "fallido").length;
  const enCurso = filas.filter((f) => f.certificado?.estado === "pendiente" || f.certificado?.estado === "redactando").length;
  const indicaciones = certificados.find((c) => c.indicaciones)?.indicaciones ?? null;
  const ninguno = certificados.length === 0;

  const etiqueta =
    redactando.length === 1
      ? `Hugo está leyendo el expediente para el ${redactando[0].tipo.nombre.toLowerCase()}…`
      : redactando.length > 1
        ? `Hugo está redactando ${redactando.length} certificados a la vez…`
        : "Hugo está preparando los certificados…";

  return (
    <div className="space-y-4">
      {!tieneDocumentos && <Aviso>El expediente está vacío. Hugo redacta con lo que haya, así que sube primero los soportes del proyecto.</Aviso>}

      <div className={cn(CLASE_TARJETA_HUGO, "space-y-4 p-5")}>
        <AutoRefresco activo={activo} cadaMs={4000} />
        <HaloHugo visible className={activo ? "opacity-40 dark:opacity-80" : "opacity-20 dark:opacity-45"} />

        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <MarcaHugo />
            <span className="rounded-full border border-slate-200/80 bg-slate-100/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
              Certificados OXI-R
            </span>
          </div>
          {activo ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-blue-700 ring-1 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25">
              <Loader2 size={12} className="animate-spin" />
              {terminados} de {terminados + enCurso} listos
            </span>
          ) : (
            <div className="min-w-64 flex-1 sm:max-w-md">
              <RedactarCertificados proyectoId={proyectoId} primeraVez={ninguno} indicacionesPrevias={indicaciones} />
            </div>
          )}
        </div>

        {activo ? (
          <div className="space-y-1">
            <ThoughtLine
              label={etiqueta}
              working
              glyph="sparkle"
              glyphColor="#cf4931"
              showTimer
              collapsible={false}
              fontSize={14}
              className="font-medium text-slate-900 dark:text-slate-100"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cada certificado tarda unos minutos: Hugo busca, lee las tablas y cuenta en el expediente antes de escribir.
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {ninguno
              ? "Hugo lee el expediente, cuenta en las tablas y redacta cada certificado como lo pide la ART. Lo que solo sabe la entidad queda resaltado en amarillo para que lo complete antes de firmar."
              : `${listos} de ${total} certificados en el expediente. Revisa lo que falta en cada uno antes de enviarlos a la entidad.`}
          </p>
        )}

        <ul className="space-y-1.5 pt-1">
          {filas.map((f) => (
            <FilaCertificado key={f.tipo.id} proyectoId={proyectoId} fila={f} activo={activo} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
      <OrbeHugo className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  );
}

function FilaCertificado({ proyectoId, fila, activo }: { proyectoId: string; fila: Fila; activo: boolean }) {
  const { tipo, certificado: c } = fila;
  const redactando = c?.estado === "redactando";
  const descarga = (d: { id: string; nombre: string }, etiqueta: string) => (
    <a href={`/api/proyectos/${proyectoId}/documentos/${d.id}`} className={LINK_DESCARGA} title={`Descargar ${d.nombre}`}>
      <Download size={13} />
      {etiqueta}
    </a>
  );

  return (
    <li
      className={cn(
        "space-y-2 rounded-xl px-3 py-2.5 transition-colors",
        redactando
          ? "border border-blue-200/80 bg-blue-50/60 shadow-2xs dark:border-blue-400/25 dark:bg-blue-500/10"
          : "border border-slate-200/70 bg-white/80 dark:border-white/8 dark:bg-white/[0.03]",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <IconoDocumento nombre="x.docx" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{tipo.nombre}</p>
          <Estado certificado={c} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {c?.documento && descarga(c.documento, "Word")}
          {c?.anexo && descarga(c.anexo, "Anexo")}
          {c && !activo && <RehacerCertificado proyectoId={proyectoId} tipo={tipo.id} indicaciones={c.indicaciones} />}
        </div>
      </div>
      <p className="ml-9 text-xs text-slate-500 dark:text-slate-400">{tipo.firma === "representante" ? "Lo firma el representante legal de la entidad." : "Lo firma la secretaría de planeación."}</p>
      {c?.estado === "listo" && (c.pendientes.length > 0 || c.fuentes.length > 0) && (
        <details className="group ml-9">
          <summary className="cursor-pointer list-none text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
            {c.pendientes.length > 0 ? "Ver lo que falta y de dónde salió" : "Ver de dónde salió"}
          </summary>
          {c.pendientes.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-slate-600 dark:text-slate-300">
              {c.pendientes.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {c.fuentes.length > 0 && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Documentos que leyó Hugo: {c.fuentes.join(", ")}.</p>
          )}
        </details>
      )}
    </li>
  );
}

function Estado({ certificado: c }: { certificado: CertificadoListado | null }) {
  const clase = "mt-0.5 flex items-center gap-1.5 text-xs";
  if (!c) {
    return (
      <p className={`${clase} text-slate-500 dark:text-slate-400`}>
        <CircleDashed size={12} className="shrink-0 text-slate-400" />
        Sin redactar
      </p>
    );
  }
  switch (c.estado) {
    case "pendiente":
      return (
        <p className={`${clase} text-slate-500 dark:text-slate-400`}>
          <Clock size={12} className="shrink-0 text-slate-400 dark:text-slate-500" />
          En cola
        </p>
      );
    case "redactando":
      return (
        <p className={`${clase} font-medium text-blue-700 dark:text-blue-300`}>
          <OrbeHugo className="size-3.5" />
          <Loader2 size={11} className="shrink-0 animate-spin" />
          Hugo lo está redactando…
        </p>
      );
    case "fallido":
      return (
        <p className={`${clase} text-red-700 dark:text-red-300`}>
          <AlertCircle size={12} className="shrink-0" />
          No se pudo redactar. {c.error ?? ""}
        </p>
      );
    case "listo":
      return c.pendientes.length === 0 ? (
        <p className={`${clase} text-emerald-700 dark:text-emerald-300`}>
          <CheckCircle2 size={12} />
          Listo para firma
        </p>
      ) : (
        <p className={`${clase} text-amber-700 dark:text-amber-300`}>
          <PencilLine size={12} />
          Borrador, {c.pendientes.length === 1 ? "falta 1 dato" : `faltan ${c.pendientes.length} datos`}
        </p>
      );
  }
}
