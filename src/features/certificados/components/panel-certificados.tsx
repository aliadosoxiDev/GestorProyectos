import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  Download,
  Landmark,
  Loader2,
  PencilLine,
  ReceiptText,
  ShieldCheck,
  Table2,
  Users,
} from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import type { CertificadoListado, PaqueteCertificados } from "../data/listar-certificados";
import { firmaCertificado, nombreCertificado, tipoCertificado, type TipoCertificado } from "../domain/catalogo";
import { esperaAClaude, redactadoEnClaude } from "../domain/entrega";
import { revisionReciente, sinTerminar } from "../domain/estados";
import { momentoDelPaquete } from "../domain/momento";
import { gruposDePuntos, porResolver } from "../domain/pendientes";
import { faltaIdMga } from "../domain/ficha-maestra";
import { ConfirmarPropuesta } from "./confirmar-propuesta";
import { AgregarCertificado, CompletarMga, PedirCambio, QuitarCertificado, RedactarFaltantes, RedactarUno } from "./redactar-certificados";
import { ResumenPlan } from "./resumen-plan";
import { ANCLA_DOCUMENTOS, ANCLA_PROPUESTA, TarjetaEstado } from "./tarjeta-estado";

/** Deja el destino de un enlace debajo de la cabecera fija de la sección. */
const ANCLA = "scroll-mt-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px)+0.75rem)]";

const LINK_DESCARGA =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

const ICONO_GRUPO: Record<string, typeof Building2> = {
  sectorial: Building2,
  alcalde: Landmark,
  etnico: Users,
  cotizacion: ReceiptText,
};

function Descarga({
  proyectoId,
  documento,
  etiqueta,
}: {
  proyectoId: string;
  documento: { id: string; nombre: string };
  etiqueta: string;
}) {
  return (
    <a
      href={`/api/proyectos/${proyectoId}/documentos/${documento.id}`}
      className={LINK_DESCARGA}
      title={`Descargar ${documento.nombre}`}
    >
      <Download size={13} />
      {etiqueta}
    </a>
  );
}

/**
 * El paquete de documentos que firma la entidad territorial, redactado por
 * Hugo con lo que hay en el expediente: el anexo compartido, los
 * certificados que van siempre y los que Hugo propone (la secretaría del
 * sector, los alcaldes, los de plan de vida, las cotizaciones), que el equipo
 * puede quitar o agregar. Cada uno se descarga en Word con lo que falta.
 */
export function PanelCertificados({
  proyectoId,
  tipos,
  motivo,
  paquete,
  municipios,
  tieneDocumentos,
}: {
  proyectoId: string;
  tipos: readonly TipoCertificado[];
  motivo: string | null;
  paquete: PaqueteCertificados;
  municipios: readonly string[];
  tieneDocumentos: boolean;
}) {
  if (motivo) return <PaqueteSinModalidad proyectoId={proyectoId} motivo={motivo} paquete={paquete} />;

  const { plan, certificados } = paquete;
  const activos = certificados.filter((c) => !c.descartado);
  const momento = momentoDelPaquete(paquete);
  const activo = momento === "preparando" || momento === "redactando";
  const redactando = activos.filter((c) => c.estado === "redactando");
  const revisando = !!(plan?.fichaMaestra && paquete.clave && !plan.revision && !paquete.desactualizado);
  const seleccion = plan?.fichaMaestra?.seleccion;
  const porConfirmar = !!(seleccion && !seleccion.aprobadas);

  const fijos = tipos.filter((t) => !t.propuesto);
  const propuestos = tipos.filter((t) => t.propuesto);
  const sinPaquete = certificados.length === 0 && plan?.estado !== "listo";
  const puedeCambiar = !activo && !porConfirmar && !paquete.desactualizado;

  const trabajo =
    momento === "preparando"
      ? "Hugo está armando el anexo y decidiendo qué documentos van…"
      : redactando.length === 1
        ? `Hugo está redactando el ${nombreDe(tipos, redactando[0]).toLowerCase()}…`
        : redactando.length > 1
          ? `Hugo está redactando ${redactando.length} documentos…`
          : "Hugo está preparando los documentos…";

  return (
    <div className="@container min-w-0 space-y-5">
      <AutoRefresco activo={activo || (revisando && revisionReciente(certificados))} cadaMs={4000} />
      <TarjetaEstado proyectoId={proyectoId} tipos={tipos.map((t) => t.id)} paquete={paquete} momento={momento} tieneDocumentos={tieneDocumentos} trabajo={trabajo} />
      {!tieneDocumentos && (momento !== "sin_propuesta" || activos.length > 0) && (
        <Aviso>El expediente está vacío. Hugo redacta con lo que haya, así que sube primero los soportes del proyecto.</Aviso>
      )}

      {puedeCambiar && faltaIdMga(plan?.fichaMaestra) && <CompletarMga proyectoId={proyectoId} />}

      {/* Una preparación que no terminó no deja anexo: su motivo ya está en la tarjeta. */}
      {plan && (plan.anexo || plan.estado === "listo") && <ResumenPlan proyectoId={proyectoId} plan={plan} porConfirmar={porConfirmar} />}

      {porConfirmar && plan?.fichaMaestra ? (
        <div id={ANCLA_PROPUESTA} className={ANCLA}>
          <ConfirmarPropuesta
            key={plan.updatedAt.getTime()}
            proyectoId={proyectoId}
            ficha={plan.fichaMaestra}
            municipiosProyecto={municipios}
            desactualizado={paquete.desactualizado}
          />
        </div>
      ) : sinPaquete ? (
        <QueLleva fijos={fijos} propuestos={propuestos} />
      ) : (
        <div id={ANCLA_DOCUMENTOS} className={cn(ANCLA, "space-y-5")}>
          {seleccion?.exclusiones && (
            <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">Decisiones del equipo. </span>
              <span className="break-words [overflow-wrap:anywhere]">{seleccion.exclusiones}</span>
            </div>
          )}
          {/* Documentos base del paquete */}
          <section className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-2 px-0.5">
              <ShieldCheck size={15} className="shrink-0 text-slate-500 dark:text-slate-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Documentos base del paquete
              </h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
                {fijos.length}
              </span>
              {puedeCambiar && (
                <div className="ml-auto">
                  <RedactarFaltantes
                    proyectoId={proyectoId}
                    tipos={fijos.map((t) => t.id)}
                    faltan={activos.filter((c) => fijos.some((t) => t.id === c.tipo) && sinTerminar(c)).length}
                  />
                </div>
              )}
            </div>
            <ul className="grid gap-2.5 @2xl:grid-cols-2">
              {fijos.map((tipo) => (
                <FilaCertificado
                  key={tipo.id}
                  proyectoId={proyectoId}
                  tipo={tipo}
                  certificado={activos.find((c) => c.tipo === tipo.id) ?? null}
                  activo={activo}
                  puedeCambiar={puedeCambiar}
                />
              ))}
            </ul>
          </section>

          {/* Documentos propuestos según el expediente */}
          <div className="space-y-4 pt-1">
            {propuestos.map((tipo) => (
              <GrupoPropuesto
                key={tipo.id}
                proyectoId={proyectoId}
                tipo={tipo}
                filas={certificados.filter((c) => c.tipo === tipo.id)}
                municipios={municipios}
                planListo={plan?.estado === "listo"}
                activo={activo}
                puedeCambiar={puedeCambiar}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Lo que lleva el paquete, antes de que Hugo lo prepare: los que van siempre y
 * los que dependen del expediente, con quién los firma. Es solo lectura: el
 * anexo va primero, porque de él salen las sedes y las cifras de todos.
 */
function QueLleva({ fijos, propuestos }: { fijos: readonly TipoCertificado[]; propuestos: readonly TipoCertificado[] }) {
  const grupos = [
    { titulo: "Van siempre", tipos: fijos },
    { titulo: "Según lo que haya en el expediente", tipos: propuestos },
  ];
  return (
    <div className="grid gap-x-8 gap-y-5 border-t border-slate-200/70 pt-5 @2xl:grid-cols-2 dark:border-white/8">
      {grupos.map((g) => (
        <section key={g.titulo} className="min-w-0">
          <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">{g.titulo}</h3>
          <ul className="mt-2.5 space-y-2.5">
            {g.tipos.map((t) => (
              <li key={t.id} className="min-w-0">
                <p className="break-words text-sm font-medium text-slate-800 dark:text-slate-100">{t.propuesto ? (t.plural ?? t.nombre) : t.nombre}</p>
                <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{firmaCertificado(t)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function nombreDe(tipos: readonly TipoCertificado[], c: CertificadoListado) {
  const tipo = tipos.find((t) => t.id === c.tipo);
  return tipo ? nombreCertificado(tipo, c.ambito) : "documento";
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
      <OrbeHugo className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  );
}

/**
 * Si la modalidad cambió después de redactar (por ejemplo, otra sugerencia de
 * Ideación), el paquete sigue en el expediente: se muestra para descargarlo,
 * sin acciones, en vez de esconderlo detrás del aviso.
 */
function PaqueteSinModalidad({
  proyectoId,
  motivo,
  paquete,
}: {
  proyectoId: string;
  motivo: string;
  paquete: PaqueteCertificados;
}) {
  const anexo = paquete.plan?.anexo ?? null;
  const documentos = paquete.certificados.flatMap((c) => {
    const tipo = tipoCertificado(c.tipo);
    return !c.descartado && c.documento
      ? [{ id: c.id, nombre: tipo ? nombreCertificado(tipo, c.ambito) : c.documento.nombre, documento: c.documento }]
      : [];
  });
  if (!anexo && documentos.length === 0) return <Aviso>{motivo}</Aviso>;
  return (
    <div className="space-y-3">
      <Aviso>{motivo} Los documentos que Hugo ya redactó siguen en el expediente.</Aviso>
      <ul className="space-y-1.5">
        {anexo && (
          <li className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-3.5 py-2.5 dark:border-white/8 dark:bg-white/[0.03]">
            <Table2 size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="min-w-0 flex-1 break-words text-sm font-medium text-slate-800 dark:text-slate-100">
              {anexo.nombre.replace(/\.xlsx$/i, "")}
            </p>
            <Descarga proyectoId={proyectoId} documento={anexo} etiqueta="Excel" />
          </li>
        )}
        {documentos.map((d) => (
          <li
            key={d.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-3.5 py-2.5 dark:border-white/8 dark:bg-white/[0.03]"
          >
            <IconoDocumento nombre="x.docx" />
            <p className="min-w-0 flex-1 break-words text-sm font-medium text-slate-800 dark:text-slate-100">
              {d.nombre}
            </p>
            <Descarga proyectoId={proyectoId} documento={d.documento} etiqueta="Word" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Los documentos de un tipo que Hugo propone: uno por municipio, secretaría o grupo. */
function GrupoPropuesto({
  proyectoId,
  tipo,
  filas,
  municipios,
  planListo,
  activo,
  puedeCambiar,
}: {
  proyectoId: string;
  tipo: TipoCertificado;
  filas: CertificadoListado[];
  municipios: readonly string[];
  planListo: boolean;
  activo: boolean;
  puedeCambiar: boolean;
}) {
  const activos = filas.filter((c) => !c.descartado);
  const quitados = filas.filter((c) => c.descartado);
  const usados = new Set(activos.map((c) => c.ambito));
  const opciones = tipo.alcance === "municipio" ? municipios.filter((m) => !usados.has(m)) : null;
  const Icono = ICONO_GRUPO[tipo.id] ?? Building2;

  return (
    <section className="space-y-2.5 rounded-2xl border border-slate-200/70 bg-slate-50/40 p-4 dark:border-white/8 dark:bg-white/[0.015]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <Icono size={15} className="shrink-0 text-slate-500 dark:text-slate-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            {tipo.plural ?? tipo.nombre}
          </h3>
          {activos.length > 0 && (
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-300">
              {activos.length}
            </span>
          )}
        </div>
        {puedeCambiar && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <RedactarFaltantes proyectoId={proyectoId} tipos={[tipo.id]} faltan={activos.filter(sinTerminar).length} />
            <AgregarCertificado proyectoId={proyectoId} tipo={tipo.id} alcance={tipo.alcance} opciones={opciones} />
          </div>
        )}
      </div>

      {activos.length > 0 ? (
        <ul className="space-y-2">
          {activos.map((c) => (
            <FilaCertificado key={c.id} proyectoId={proyectoId} tipo={tipo} certificado={c} activo={activo} puedeCambiar={puedeCambiar} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200/80 bg-white/60 px-3.5 py-2.5 text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
          {planListo ? "Hugo no lo propuso con lo que hay en el expediente." : "Hugo decide si va al leer el expediente."}
        </p>
      )}

      {quitados.length > 0 && (
        <details className="group pt-1">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
            <span>{quitados.length === 1 ? "1 quitado por el equipo" : `${quitados.length} quitados por el equipo`}</span>
            <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 space-y-1.5">
            {quitados.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/60 bg-white/70 px-3 py-2 text-xs text-slate-600 dark:border-white/8 dark:bg-white/[0.03] dark:text-slate-300"
              >
                <span className="min-w-0 break-words">{nombreCertificado(tipo, c.ambito)}</span>
                {!activo && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar={false} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function FilaCertificado({
  proyectoId,
  tipo,
  certificado: c,
  activo,
  puedeCambiar,
}: {
  proyectoId: string;
  tipo: TipoCertificado;
  certificado: CertificadoListado | null;
  activo: boolean;
  puedeCambiar: boolean;
}) {
  const redactando = c?.estado === "redactando";
  return (
    <li
      className={cn(
        "min-w-0 space-y-2 rounded-xl p-3.5 transition-colors",
        redactando
          ? "border border-blue-200/90 bg-blue-50/60 shadow-2xs dark:border-blue-400/25 dark:bg-blue-500/10"
          : "border border-slate-200/80 bg-white shadow-2xs hover:border-slate-300/80 dark:border-white/8 dark:bg-white/[0.03] dark:hover:border-white/15",
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="mt-0.5 shrink-0">
          <IconoDocumento nombre="x.docx" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="min-w-0 break-words text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {nombreCertificado(tipo, c?.ambito ?? "")}
          </p>
          <Estado certificado={c} />
          {c && redactadoEnClaude(c) && <p className="text-[11px] text-slate-500 dark:text-slate-400">Redactado en Claude</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {c?.documento && (
            <Descarga
              proyectoId={proyectoId}
              documento={c.documento}
              etiqueta={c.estado === "listo" ? "Word" : "Word anterior"}
            />
          )}
          {tipo.id === "cotizacion" && c?.estado === "listo" && c.documento && c.documento.versionId === c.versionGeneradaId && (
            <a
              href={`/api/proyectos/${proyectoId}/certificados/${c.id}/excel`}
              className={LINK_DESCARGA}
              title="Descargar el Excel que llena el proveedor, con el cuadro, las fichas y los lugares de entrega"
            >
              <Download size={13} />
              Excel del proveedor
            </a>
          )}
          {c && puedeCambiar && sinTerminar(c) && <RedactarUno proyectoId={proyectoId} certificadoId={c.id} />}
          {c && !activo && tipo.propuesto && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar />}
        </div>
      </div>
      <p className="min-w-0 break-words pl-7 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{firmaCertificado(tipo)}</p>
      {c?.motivo && tipo.propuesto && (
        <details className="group pl-7">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
            <span>Por qué va</span>
            <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mt-1.5 break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-slate-600 dark:text-slate-300">{c.motivo}</p>
        </details>
      )}
      {c && puedeCambiar && (
        <div className="pl-7">
          <PedirCambio
            proyectoId={proyectoId}
            certificadoId={c.id}
            indicaciones={c.indicaciones}
            editadoAMano={c.estado === "listo" && !!c.documento && c.documento.versionId !== c.versionGeneradaId}
          />
        </div>
      )}
      {c?.estado === "listo" && (c.pendientes.length > 0 || c.fuentes.length > 0) && (
        <details className="group pl-7">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300 [&::-webkit-details-marker]:hidden">
            <span>{c.pendientes.length > 0 ? "Ver lo que falta y de dónde salió" : "Ver de dónde salió"}</span>
            <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-2 space-y-2 rounded-lg border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/8 dark:bg-white/[0.02]">
            {c.pendientes.length > 0 && (
              <div className="space-y-3">
                {gruposDePuntos(c.pendientes).map(({ grupo, puntos }) => (
                  <div key={grupo}>
                    <p className={cn("text-xs font-semibold", COLOR_GRUPO[grupo])}>{TITULO_GRUPO[grupo]}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-200">
                      {puntos.map((p) => (
                        <li key={p.texto} className="break-words [overflow-wrap:anywhere]">
                          {p.texto}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            {c.fuentes.length > 0 && (
              <p className="break-words [overflow-wrap:anywhere] text-[11px] text-slate-500 dark:text-slate-400">
                {redactadoEnClaude(c) ? "Documentos que citó Claude" : "Documentos que leyó Hugo"}: {c.fuentes.join(", ")}.
              </p>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

const TITULO_GRUPO = { firma: "Resolver antes de firmar", sinClasificar: "Sin clasificar, puede haber algo que impida firmar", equipo: "Por revisar con el equipo", entidad: "Lo completa quien firma" } as const;

const COLOR_GRUPO = {
  firma: "text-rose-700 dark:text-rose-300",
  sinClasificar: "text-amber-800 dark:text-amber-200",
  equipo: "text-slate-800 dark:text-slate-100",
  entidad: "text-slate-600 dark:text-slate-300",
} as const;

/** Lo que falta en una frase: lo que impide firmar manda sobre lo demás. */
function textoBorrador(pendientes: CertificadoListado["pendientes"]) {
  const firma = pendientes.filter((p) => p.clase === "firma").length;
  if (firma) return `${firma} por resolver antes de firmar`;
  const equipo = porResolver(pendientes);
  return equipo ? `Borrador, ${equipo} por revisar` : "Borrador, lo completa quien firma";
}

function Estado({ certificado: c }: { certificado: CertificadoListado | null }) {
  const pill = "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium";
  if (!c) {
    return (
      <span className={cn(pill, "bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-400")}>
        <CircleDashed size={11} className="shrink-0" />
        Sin redactar
      </span>
    );
  }
  switch (c.estado) {
    case "pendiente":
      return (
        <span className={cn(pill, "bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300")}>
          <Clock size={11} className="shrink-0" />
          En cola
        </span>
      );
    case "redactando":
      return (
        <span className={cn(pill, "bg-blue-100/80 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300")}>
          <OrbeHugo className="size-3" />
          <Loader2 size={10} className="shrink-0 animate-spin" />
          Hugo lo está redactando…
        </span>
      );
    case "fallido":
      if (c.error === DETENIDO_POR_EL_EQUIPO || esperaAClaude(c)) {
        return (
          <span className={cn(pill, "bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300")}>
            <CircleDashed size={11} className="shrink-0" />
            {c.error}
          </span>
        );
      }
      return (
        <span className={cn(pill, "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300")}>
          <AlertCircle size={11} className="shrink-0" />
          No se pudo redactar. {c.error ?? ""}
        </span>
      );
    case "listo":
      if (!c.documento) {
        return (
          <span className={cn(pill, "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300")}>
            Falta el Word en el expediente. Vuelve a redactarlo.
          </span>
        );
      }
      if (c.versionGeneradaId !== c.documento.versionId) {
        return (
          <span className={cn(pill, "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300")}>
            Versión sin revisión automática
          </span>
        );
      }
      return c.pendientes.length === 0 ? (
        <span className={cn(pill, "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300")}>
          <CheckCircle2 size={11} className="shrink-0" />
          Borrador para revisión
        </span>
      ) : (
        <span className={cn(pill, "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300")}>
          <PencilLine size={11} className="shrink-0" />
          {textoBorrador(c.pendientes)}
        </span>
      );
  }
}
