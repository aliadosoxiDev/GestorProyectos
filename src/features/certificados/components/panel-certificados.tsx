import Link from "next/link";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  Download,
  FileArchive,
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
import { BotonDetener } from "@/components/hugo/boton-detener";
import { CLASE_TARJETA_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import { detenerCertificados } from "../actions";
import type { CertificadoListado, PaqueteCertificados } from "../data/listar-certificados";
import { firmaCertificado, nombreCertificado, tipoCertificado, type TipoCertificado } from "../domain/catalogo";
import { esperaAClaude, redactadoEnClaude } from "../domain/entrega";
import { paqueteEnProceso, revisionReciente, sinTerminar } from "../domain/estados";
import { porClase, porResolver } from "../domain/pendientes";
import { faltaIdMga } from "../domain/ficha-maestra";
import { ConfirmarPropuesta } from "./confirmar-propuesta";
import { AgregarCertificado, CompletarMga, PedirCambio, QuitarCertificado, RedactarCertificados, RedactarFaltantes, RedactarUno } from "./redactar-certificados";
import { ResumenPlan } from "./resumen-plan";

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
  const activo = paqueteEnProceso(paquete);
  const planificando = plan?.estado === "pendiente" || plan?.estado === "redactando";
  const redactando = activos.filter((c) => c.estado === "redactando");
  const listos = activos.filter((c) => c.estado === "listo" && c.documento).length;
  const terminados = activos.filter((c) => c.estado === "listo" || c.estado === "fallido").length;
  const enClaude = activos.filter(esperaAClaude).length;
  const revisando = !!(plan?.fichaMaestra && paquete.clave && !plan.revision && !paquete.desactualizado);
  const seleccion = plan?.fichaMaestra?.seleccion;
  const porConfirmar = !!(seleccion && !seleccion.aprobadas);
  const ninguno = certificados.length === 0 && !plan;

  const fijos = tipos.filter((t) => !t.propuesto);
  const propuestos = tipos.filter((t) => t.propuesto);
  const sinPaquete = certificados.length === 0 && plan?.estado !== "listo";
  const puedeCambiar = !activo && !porConfirmar && !paquete.desactualizado;

  const etiqueta =
    activo && planificando
      ? "Hugo está armando el anexo y decidiendo qué documentos van…"
      : redactando.length === 1
        ? `Hugo está redactando el ${nombreDe(tipos, redactando[0]).toLowerCase()}…`
        : redactando.length > 1
          ? `Hugo está redactando ${redactando.length} documentos…`
          : "Hugo está preparando los documentos…";

  return (
    <div className="min-w-0 space-y-4">
      {!tieneDocumentos && (
        <Aviso>
          El expediente está vacío. Hugo redacta con lo que haya, así que sube primero los soportes del proyecto.
        </Aviso>
      )}

      <div className={cn(CLASE_TARJETA_HUGO, "min-w-0 space-y-5 p-5 sm:p-6")}>
        <AutoRefresco activo={activo || (revisando && revisionReciente(certificados))} cadaMs={4000} />
        <HaloHugo visible className={activo ? "opacity-40 dark:opacity-80" : "opacity-20 dark:opacity-45"} />

        {/* Cabecera principal */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <MarcaHugo />
              <span className="rounded-full border border-slate-200/80 bg-slate-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
                Certificados OXI-R
              </span>
            </div>
            {!activo && (
              <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {porConfirmar
                  ? "Hugo ya leyó el expediente. Revisa el anexo y la lista, y confirma para que redacte."
                  : sinPaquete
                    ? "Hugo lee el expediente, arma el anexo de sedes o activos y te dice qué documentos van. Redacta cuando le des el visto bueno."
                    : `${listos} de ${activos.length} documentos listos en el expediente. Revisa los pendientes de cada uno antes de enviarlos a la entidad.`}
              </p>
            )}
          </div>

          {activo ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <span className="inline-flex shrink-0 items-center gap-1.5 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                <Loader2 size={13} className="animate-spin text-blue-600 dark:text-blue-400" />
                {planificando ? "Preparando el paquete" : `${terminados} de ${activos.length} procesados`}
              </span>
              <BotonDetener detener={detenerCertificados.bind(null, proyectoId)} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {listos > 0 && (
                <a
                  href={`/api/proyectos/${proyectoId}/certificados/paquete`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/10"
                  title={
                    paquete.control.bloqueos.length
                      ? "Descargar el paquete. Tiene puntos por resolver antes de enviarlo a la entidad"
                      : "Descargar el paquete numerado y en carpetas, con el anexo, como se envía a la entidad"
                  }
                >
                  <FileArchive size={13} />
                  Paquete en zip
                </a>
              )}
              <div className="min-w-60 sm:max-w-md">
                <RedactarCertificados
                  proyectoId={proyectoId}
                  primeraVez={ninguno}
                  indicacionesPrevias={plan?.indicaciones ?? null}
                />
              </div>
            </div>
          )}
        </div>

        {/* Estado en vivo cuando Hugo trabaja */}
        {activo && (
          <div className="rounded-2xl border border-blue-200/70 bg-blue-50/50 px-4 py-3.5 dark:border-blue-400/20 dark:bg-blue-500/[0.08]">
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
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {planificando
                ? "Podrás revisar la propuesta y marcar qué documentos van antes de generar los Word."
                : "Hugo lee el expediente una vez por tipo de documento y redacta en paralelo los de varios municipios."}
            </p>
          </div>
        )}

        {!activo && paquete.alcance.cambios.length > 0 && (
          <Aviso>
            {porConfirmar ? "Esta propuesta se hizo" : "Estos documentos se hicieron"} antes de cambiar el alcance, y sus sedes o cantidades pueden no ser las de ahora. Mira{" "}
            <Link href={rutaEscritorio(proyectoId, "alcance")} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
              qué cambió
            </Link>{" "}
            y prepara una nueva propuesta.
          </Aviso>
        )}
        {!activo && paquete.alcance.porConfirmar && (
          <Aviso>Hay un cambio de alcance por confirmar en la carpeta Alcance. Resuélvelo antes de preparar o firmar los certificados.</Aviso>
        )}

        {/* Bloque del Anexo A, resumen plegable, ficha maestra y avisos */}
        {plan && <ResumenPlan proyectoId={proyectoId} plan={plan} porConfirmar={porConfirmar} />}

        {/* Formulario de confirmación o lista de documentos */}
        {porConfirmar && plan?.fichaMaestra ? (
          <ConfirmarPropuesta
            key={plan.updatedAt.getTime()}
            proyectoId={proyectoId}
            ficha={plan.fichaMaestra}
            municipiosProyecto={municipios}
            desactualizado={paquete.desactualizado}
          />
        ) : sinPaquete ? (
          <QueLleva fijos={fijos} propuestos={propuestos} />
        ) : (
          <>
            {puedeCambiar && enClaude > 0 && (
              <Aviso>
                {enClaude === 1 ? "Falta redactar 1 documento en Claude." : `Faltan ${enClaude} documentos por redactar en Claude.`} Pídeselo allá con el nombre del proyecto y recarga esta página para ver lo que llega. Si cambias de idea, Hugo también puede redactar desde aquí.
              </Aviso>
            )}

            {puedeCambiar && faltaIdMga(plan?.fichaMaestra) && <CompletarMga proyectoId={proyectoId} />}

            {/* Mientras Hugo redacta, lo que falta por terminar no es un problema que resolver. */}
            {plan?.estado === "listo" && !activo && <RevisionDelPaquete paquete={paquete} />}

            {seleccion?.exclusiones && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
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
              <ul className="grid gap-2.5 md:grid-cols-2">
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
          </>
        )}
      </div>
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
    <div className="grid gap-x-8 gap-y-5 border-t border-slate-200/70 pt-5 md:grid-cols-2 dark:border-white/8">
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
        {!activo && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {puedeCambiar && <RedactarFaltantes proyectoId={proyectoId} tipos={[tipo.id]} faltan={activos.filter(sinTerminar).length} />}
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
                {porClase(c.pendientes).map(({ clase, pendientes }) => (
                  <div key={clase}>
                    <p className={cn("text-xs font-semibold", clase === "firma" ? "text-rose-700 dark:text-rose-300" : "text-slate-800 dark:text-slate-100")}>{TITULO_CLASE[clase]}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-200">
                      {pendientes.map((p) => (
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

const TITULO_CLASE = { firma: "Resolver antes de firmar", equipo: "Por revisar con el equipo", entidad: "Lo completa quien firma" } as const;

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

function RevisionDelPaquete({ paquete }: { paquete: PaqueteCertificados }) {
  const { plan, clave, desactualizado, cambiosExpediente, alcance } = paquete;
  const revision = plan?.revision;
  let estado = "Hugo comparará los documentos cuando estén todos redactados y vigentes.";
  if (desactualizado && alcance.cambios.length > 0) {
    estado = "Los documentos se hicieron con el alcance anterior. Prepara una nueva propuesta antes de firmar o enviar.";
  } else if (desactualizado) {
    estado = "Cambió el proyecto, la idea, el presupuesto o una fuente del paquete. Prepara una nueva propuesta antes de enviar.";
  } else if (!plan?.fichaMaestra) {
    estado = "Prepara una nueva propuesta para revisar la ficha y los documentos.";
  } else if (revision?.error) {
    estado = "No se pudo completar la revisión automática. Compara los documentos antes de enviarlos.";
  } else if (revision) {
    estado = revision.hallazgos.length
      ? "Confirma estas diferencias antes de enviar."
      : "Hugo no detectó diferencias. Revisa los pendientes y los soportes antes de enviar.";
  } else if (clave) {
    estado = revisionReciente(paquete.certificados)
      ? "Revisión pendiente. Hugo compara las cifras, los firmantes y los datos del proyecto."
      : "La revisión no terminó. Comprueba los documentos manualmente antes de enviar.";
  }

  const metricas = [
    { nombre: "Filas del anexo", valor: plan?.fichaMaestra?.filasAnexo ?? "Sin anexo", alerta: false },
    { nombre: "Alcaldes", valor: `${paquete.control.alcaldes} de ${paquete.control.esperados}`, alerta: false },
    { nombre: "Planes de vida", valor: paquete.control.etnicos, alerta: false },
    { nombre: "Cotizaciones", valor: paquete.control.cotizaciones, alerta: false },
    { nombre: "Puntos por revisar", valor: paquete.control.pendientes, alerta: paquete.control.pendientes > 0 },
  ];

  const hallazgosFiltrados = revision?.hallazgos.filter((h) => !paquete.control.bloqueos.includes(h)) ?? [];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Control antes del envío</h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">{estado}</span>
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2.5">
        {metricas.map((m) => (
          <div
            key={m.nombre}
            className={cn(
              "rounded-xl border p-2.5",
              m.alerta
                ? "border-amber-200/80 bg-amber-50/60 dark:border-amber-400/20 dark:bg-amber-500/10"
                : "border-slate-200/70 bg-slate-50/70 dark:border-white/8 dark:bg-white/[0.03]",
            )}
          >
            <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{m.nombre}</dt>
            <dd
              className={cn(
                "mt-1 text-sm font-semibold tabular-nums",
                m.alerta ? "text-amber-800 dark:text-amber-200" : "text-slate-900 dark:text-slate-100",
              )}
            >
              {m.valor}
            </dd>
          </div>
        ))}
      </dl>

      {paquete.control.bloqueos.length > 0 && (
        <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3 text-xs text-rose-900 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertCircle size={13} className="shrink-0 text-rose-600 dark:text-rose-400" />
            Antes de enviar el paquete, resuelve estos puntos
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {paquete.control.bloqueos.map((b) => (
              <li key={b} className="break-words [overflow-wrap:anywhere]">
                {b}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!desactualizado && plan?.fichaMaestra && cambiosExpediente > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {cambiosExpediente === 1 ? "Hay 1 archivo nuevo o cambiado" : `Hay ${cambiosExpediente} archivos nuevos o cambiados`}{" "}
          en el expediente desde que se preparó el paquete. Rehacer un documento los tiene en cuenta. Para que entren en la ficha maestra, prepara una nueva propuesta.
        </p>
      )}

      {hallazgosFiltrados.length > 0 && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
            Diferencias detectadas en la revisión
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {hallazgosFiltrados.map((h) => (
              <li key={h} className="break-words [overflow-wrap:anywhere]">
                {h}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
