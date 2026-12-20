import { AlertCircle, CheckCircle2, CircleDashed, Clock, Download, Loader2, PencilLine, Table2 } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { CLASE_TARJETA_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import type { CertificadoListado, PaqueteCertificados, PlanListado } from "../data/listar-certificados";
import { firmaCertificado, nombreCertificado, tipoCertificado, type TipoCertificado } from "../domain/catalogo";
import { paqueteEnProceso, revisionReciente } from "../domain/estados";
import { ConfirmarPropuesta } from "./confirmar-propuesta";
import { AgregarCertificado, QuitarCertificado, RedactarCertificados, RehacerCertificado } from "./redactar-certificados";

const LINK_DESCARGA =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

function Descarga({ proyectoId, documento, etiqueta }: { proyectoId: string; documento: { id: string; nombre: string }; etiqueta: string }) {
  return (
    <a href={`/api/proyectos/${proyectoId}/documentos/${documento.id}`} className={LINK_DESCARGA} title={`Descargar ${documento.nombre}`}>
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
  const activo = paqueteEnProceso(paquete);
  const planificando = plan?.estado === "pendiente" || plan?.estado === "redactando";
  const redactando = activos.filter((c) => c.estado === "redactando");
  const listos = activos.filter((c) => c.estado === "listo" && c.documento).length;
  const terminados = activos.filter((c) => c.estado === "listo" || c.estado === "fallido").length;
  const revisando = !!(plan?.fichaMaestra && paquete.clave && !plan.revision && !paquete.desactualizado);
  const seleccion = plan?.fichaMaestra?.seleccion;
  const porConfirmar = seleccion && !seleccion.aprobadas;
  const ninguno = certificados.length === 0;

  const etiqueta =
    activo && planificando
      ? "Hugo está armando el anexo y decidiendo qué documentos van…"
      : redactando.length === 1
        ? `Hugo está redactando el ${nombreDe(tipos, redactando[0]).toLowerCase()}…`
        : redactando.length > 1
          ? `Hugo está redactando ${redactando.length} documentos…`
          : "Hugo está preparando los documentos…";

  return (
    <div className="space-y-4">
      {!tieneDocumentos && <Aviso>El expediente está vacío. Hugo redacta con lo que haya, así que sube primero los soportes del proyecto.</Aviso>}

      <div className={cn(CLASE_TARJETA_HUGO, "space-y-4 p-5")}>
        <AutoRefresco activo={activo || (revisando && revisionReciente(certificados))} cadaMs={4000} />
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
              {planificando ? "Preparando el paquete" : `${terminados} de ${activos.length} procesados`}
            </span>
          ) : (
            <div className="min-w-64 flex-1 sm:max-w-md">
              <RedactarCertificados proyectoId={proyectoId} primeraVez={ninguno} indicacionesPrevias={plan?.indicaciones ?? null} />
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
              {planificando ? "Podrás revisar la propuesta antes de generar los Word." : "Hugo lee el expediente una vez por tipo de documento y redacta en paralelo los de varios municipios."}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 text-sm text-slate-600 dark:text-slate-300">
              {porConfirmar ? "Revisa el anexo y confirma la propuesta antes de redactar los Word." : ninguno
                ? "Hugo arma el anexo con la relación de sedes o activos, decide qué documentos pide el expediente (la secretaría del sector, cada alcalde, los planes de vida, las cotizaciones) y espera tu confirmación antes de redactar. Lo que solo sabe la entidad queda resaltado en amarillo."
                : `${listos} de ${activos.length} documentos en el expediente. Revisa lo que falta en cada uno antes de enviarlos a la entidad.`}
            </p>
            {listos > 0 && (
              <a
                href={`/api/proyectos/${proyectoId}/certificados/paquete`}
                className={LINK_DESCARGA}
                title={paquete.control.bloqueos.length
                  ? "Descargar el paquete. Tiene puntos por resolver antes de enviarlo a la entidad"
                  : "Descargar el paquete numerado y en carpetas, con el anexo, como se envía a la entidad"}
              >
                <Download size={13} />
                Paquete en zip
              </a>
            )}
          </div>
        )}

        {plan && <PlanDelPaquete proyectoId={proyectoId} plan={plan} />}

        {porConfirmar && plan?.fichaMaestra ? (
          <ConfirmarPropuesta key={plan.updatedAt.getTime()} proyectoId={proyectoId} ficha={plan.fichaMaestra} desactualizado={paquete.desactualizado} />
        ) : <>
        {plan?.estado === "listo" && <RevisionDelPaquete paquete={paquete} />}
        {seleccion?.exclusiones && <p className="text-sm">Decisiones del equipo. {seleccion.exclusiones}</p>}

        <div className="space-y-4 pt-1">
          {tipos.map((tipo) =>
            tipo.propuesto ? (
              <GrupoPropuesto
                key={tipo.id}
                proyectoId={proyectoId}
                tipo={tipo}
                filas={certificados.filter((c) => c.tipo === tipo.id)}
                municipios={municipios}
                planListo={plan?.estado === "listo"}
                activo={activo}
              />
            ) : (
              <ul key={tipo.id}>
                <FilaCertificado proyectoId={proyectoId} tipo={tipo} certificado={activos.find((c) => c.tipo === tipo.id) ?? null} activo={activo} />
              </ul>
            ),
          )}
        </div>
        </>}
      </div>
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
function PaqueteSinModalidad({ proyectoId, motivo, paquete }: { proyectoId: string; motivo: string; paquete: PaqueteCertificados }) {
  const anexo = paquete.plan?.anexo ?? null;
  const documentos = paquete.certificados.flatMap((c) => {
    const tipo = tipoCertificado(c.tipo);
    return !c.descartado && c.documento ? [{ id: c.id, nombre: tipo ? nombreCertificado(tipo, c.ambito) : c.documento.nombre, documento: c.documento }] : [];
  });
  if (!anexo && documentos.length === 0) return <Aviso>{motivo}</Aviso>;
  return (
    <div className="space-y-3">
      <Aviso>{motivo} Los documentos que Hugo ya redactó siguen en el expediente.</Aviso>
      <ul className="space-y-1.5">
        {anexo && (
          <li className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2.5 dark:border-white/8 dark:bg-white/[0.03]">
            <Table2 size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p className="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{anexo.nombre.replace(/\.xlsx$/i, "")}</p>
            <Descarga proyectoId={proyectoId} documento={anexo} etiqueta="Excel" />
          </li>
        )}
        {documentos.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2.5 dark:border-white/8 dark:bg-white/[0.03]">
            <IconoDocumento nombre="x.docx" />
            <p className="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{d.nombre}</p>
            <Descarga proyectoId={proyectoId} documento={d.documento} etiqueta="Word" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** El anexo compartido y lo que Hugo le dice al equipo sobre el paquete. */
function PlanDelPaquete({ proyectoId, plan }: { proyectoId: string; plan: PlanListado }) {
  if (plan.estado === "pendiente" || plan.estado === "redactando") return null;
  return (
    <div className="space-y-2 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2.5 dark:border-white/8 dark:bg-white/[0.03]">
      <div className="flex flex-wrap items-center gap-3">
        <Table2 size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{plan.anexo?.nombre.replace(/\.xlsx$/i, "") ?? "Anexo del proyecto"}</p>
          {plan.estado === "fallido" ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle size={12} className="shrink-0" />
              Hugo no pudo preparar el paquete. {plan.error ?? ""}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {plan.anexo ? "La relación que usan todos los documentos. La entidad la valida en la última columna." : "Revisa las fuentes y prepara una nueva propuesta."}
            </p>
          )}
        </div>
        {plan.anexo && <Descarga proyectoId={proyectoId} documento={plan.anexo} etiqueta="Excel" />}
      </div>
      {plan.fichaMaestra && (
        <details className="ml-8 text-sm">
          <summary className="cursor-pointer font-medium">Ficha maestra y fuentes</summary>
          <dl className="mt-2 divide-y divide-slate-200 dark:divide-white/10">
            {plan.fichaMaestra.datos.map(d => (
              <div key={d.campo} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]">
                <dt className="font-medium">{d.campo}</dt>
                <dd className="min-w-0 break-words">{d.valor}
                  <p className="text-xs text-slate-500 dark:text-slate-400">{d.fuente}, {d.ubicacion}</p>
                </dd>
              </div>
            ))}
          </dl>
          {plan.fichaMaestra.filasAnexo !== null && <p className="text-xs">El anexo tiene {plan.fichaMaestra.filasAnexo} filas de datos.</p>}
        </details>
      )}
      {(plan.resumen || plan.avisos.length > 0) && (
        <div className="ml-8 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {plan.resumen && <p>{plan.resumen}</p>}
          {plan.avisos.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-amber-700 dark:text-amber-300">
              {plan.avisos.filter(a => !plan.fichaMaestra?.seleccion?.aprobadas || !/^Falta sustentar el dato de la ficha maestra “(Nombre del proyecto|ID MGA)”/.test(a)).map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
        </div>
      )}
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
}: {
  proyectoId: string;
  tipo: TipoCertificado;
  filas: CertificadoListado[];
  municipios: readonly string[];
  planListo: boolean;
  activo: boolean;
}) {
  const activos = filas.filter((c) => !c.descartado);
  const quitados = filas.filter((c) => c.descartado);
  const usados = new Set(activos.map((c) => c.ambito));
  const opciones = tipo.alcance === "municipio" ? municipios.filter((m) => !usados.has(m)) : null;

  return (
    <section className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {tipo.plural ?? tipo.nombre}
          {activos.length > 1 && <span className="ml-1.5 font-normal tabular-nums">{activos.length}</span>}
        </h3>
        {!activo && <AgregarCertificado proyectoId={proyectoId} tipo={tipo.id} alcance={tipo.alcance} opciones={opciones} />}
      </div>
      {activos.length > 0 ? (
        <ul className="space-y-1.5">
          {activos.map((c) => (
            <FilaCertificado key={c.id} proyectoId={proyectoId} tipo={tipo} certificado={c} activo={activo} />
          ))}
        </ul>
      ) : (
        <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
          {planListo ? "Hugo no lo propuso con lo que hay en el expediente." : "Hugo decide si va al leer el expediente."}
        </p>
      )}
      {quitados.length > 0 && (
        <details className="px-1">
          <summary className="cursor-pointer list-none text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
            {quitados.length === 1 ? "1 quitado por el equipo" : `${quitados.length} quitados por el equipo`}
          </summary>
          <ul className="mt-1.5 space-y-1">
            {quitados.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span>{nombreCertificado(tipo, c.ambito)}</span>
                {!activo && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar={false} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function FilaCertificado({ proyectoId, tipo, certificado: c, activo }: { proyectoId: string; tipo: TipoCertificado; certificado: CertificadoListado | null; activo: boolean }) {
  const redactando = c?.estado === "redactando";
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
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{nombreCertificado(tipo, c?.ambito ?? "")}</p>
          <Estado certificado={c} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {c?.documento && <Descarga proyectoId={proyectoId} documento={c.documento} etiqueta={c.estado === "listo" ? "Word" : "Word anterior"} />}
          {c && !activo && <RehacerCertificado proyectoId={proyectoId} certificadoId={c.id} />}
          {c && !activo && tipo.propuesto && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar />}
        </div>
      </div>
      <p className="ml-9 text-xs text-slate-500 dark:text-slate-400">
        {firmaCertificado(tipo)}
        {c?.motivo && tipo.propuesto && <span className="ml-1">{c.motivo}</span>}
      </p>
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
          {c.fuentes.length > 0 && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Documentos que leyó Hugo: {c.fuentes.join(", ")}.</p>}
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
      if (!c.documento) return <p className={clase}>Falta el Word en el expediente. Vuelve a redactarlo.</p>;
      if (c.versionGeneradaId !== c.documento.versionId) return <p className={clase}>Versión sin revisión automática</p>;
      return c.pendientes.length === 0 ? (
        <p className={`${clase} text-emerald-700 dark:text-emerald-300`}>
          <CheckCircle2 size={12} />
          Borrador para revisión
        </p>
      ) : (
        <p className={`${clase} text-amber-700 dark:text-amber-300`}>
          <PencilLine size={12} />
          Borrador, {c.pendientes.length === 1 ? "1 pendiente" : `${c.pendientes.length} pendientes`}
        </p>
      );
  }
}

function RevisionDelPaquete({ paquete }: { paquete: PaqueteCertificados }) {
  const { plan, clave, desactualizado, cambiosExpediente } = paquete;
  const revision = plan?.revision;
  let estado = "Hugo comparará los documentos cuando estén todos redactados y vigentes.";
  if (desactualizado) estado = "Cambió el proyecto, la idea, el presupuesto o una fuente del paquete. Prepara una nueva propuesta antes de enviar.";
  else if (!plan?.fichaMaestra) estado = "Prepara una nueva propuesta para revisar la ficha y los documentos.";
  else if (revision?.error) estado = "No se pudo completar la revisión automática. Compara los documentos antes de enviarlos.";
  else if (revision) estado = revision.hallazgos.length ? "Confirma estas diferencias antes de enviar." : "Hugo no detectó diferencias. Revisa los pendientes y los soportes antes de enviar.";
  else if (clave) estado = revisionReciente(paquete.certificados)
    ? "Revisión pendiente. Hugo compara las cifras, los firmantes y los datos del proyecto."
    : "La revisión no terminó. Comprueba los documentos manualmente antes de enviar.";
  return (
    <section className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
      <h3 className="font-medium">Control antes del envío</h3>
      <dl className="my-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
        {[
          ["Filas del anexo", plan?.fichaMaestra?.filasAnexo ?? "Sin anexo"],
          ["Alcaldes", `${paquete.control.alcaldes} de ${paquete.control.esperados}`],
          ["Planes de vida", paquete.control.etnicos],
          ["Cotizaciones", paquete.control.cotizaciones],
          ["Pendientes en Word", paquete.control.pendientes],
        ].map(([nombre, valor]) => (
          <div key={nombre} className="rounded-lg bg-slate-50 p-2 dark:bg-white/5">
            <dt>{nombre}</dt><dd className="mt-1 font-semibold tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
      {!!paquete.control.bloqueos.length && (
        <div className="mb-3 text-xs text-red-800 dark:text-red-300">
          <p className="font-medium">Antes de enviar el paquete, resuelve estos puntos</p>
          <ul className="list-disc pl-4">{paquete.control.bloqueos.map(b => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
      <p className="mt-1 text-xs">{estado}</p>
      {!desactualizado && plan?.fichaMaestra && cambiosExpediente > 0 && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {cambiosExpediente === 1 ? "Hay 1 archivo nuevo o cambiado" : `Hay ${cambiosExpediente} archivos nuevos o cambiados`} en el expediente desde que se preparó el paquete. Rehacer un documento los tiene en cuenta. Para que entren en la ficha maestra, prepara una nueva propuesta.
        </p>
      )}
      {!!revision?.hallazgos.length && (
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-800 dark:text-amber-300">
          {revision.hallazgos.filter(h => !paquete.control.bloqueos.includes(h)).map(h => <li key={h}>{h}</li>)}
        </ul>
      )}
    </section>
  );
}
