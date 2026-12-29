import { Download, Table2 } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import type { CertificadoListado, PaqueteCertificados } from "../data/listar-certificados";
import { firmaCertificado, nombreCertificado, tipoCertificado, type TipoCertificado } from "../domain/catalogo";
import { revisionReciente } from "../domain/estados";
import { momentoDelPaquete } from "../domain/momento";
import { faltaIdMga } from "../domain/ficha-maestra";
import { ConfirmarPropuesta } from "./confirmar-propuesta";
import { ListaCertificados, type GrupoLista } from "./lista-certificados";
import { CompletarMga } from "./redactar-certificados";
import { ResumenPlan } from "./resumen-plan";
import { ANCLA_PROPUESTA, TarjetaEstado } from "./tarjeta-estado";

/** Deja el destino de un enlace debajo de la cabecera fija de la sección. */
const ANCLA = "scroll-mt-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px)+0.75rem)]";

const LINK_DESCARGA =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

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

  const anexo = plan && (plan.anexo || plan.estado === "listo") ? <ResumenPlan proyectoId={proyectoId} plan={plan} porConfirmar={porConfirmar} /> : null;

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
      {!porConfirmar && anexo}

      {porConfirmar && plan?.fichaMaestra ? (
        <div id={ANCLA_PROPUESTA} className={ANCLA}>
          <ConfirmarPropuesta
            key={plan.updatedAt.getTime()}
            proyectoId={proyectoId}
            ficha={plan.fichaMaestra}
            municipiosProyecto={municipios}
            desactualizado={paquete.desactualizado}
            anexo={anexo}
            conAnteriores={activos.length > 0}
          />
        </div>
      ) : sinPaquete ? (
        <QueLleva fijos={fijos} propuestos={propuestos} />
      ) : (
        <div className="space-y-5">
          {seleccion?.exclusiones && (
            <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">Decisiones del equipo. </span>
              <span className="break-words [overflow-wrap:anywhere]">{seleccion.exclusiones}</span>
            </div>
          )}
          <ListaCertificados
            proyectoId={proyectoId}
            grupos={gruposDeLaLista(fijos, propuestos, certificados, municipios)}
            planListo={plan?.estado === "listo"}
            activo={activo}
            puedeCambiar={puedeCambiar}
          />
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

/** Lo que la lista necesita de cada documento. El catálogo se queda en el servidor, con las guías de redacción. */
function gruposDeLaLista(fijos: readonly TipoCertificado[], propuestos: readonly TipoCertificado[], certificados: CertificadoListado[], municipios: readonly string[]): GrupoLista[] {
  const base: GrupoLista = {
    id: "base",
    titulo: "Documentos base",
    firma: "Van siempre. Los firman el representante legal y planeación.",
    propuesto: false,
    alcance: "proyecto",
    opciones: null,
    filas: fijos.map((t) => {
      const c = certificados.find((x) => x.tipo === t.id && !x.descartado) ?? null;
      return { id: c?.id ?? t.id, nombre: t.nombre, firma: firmaCertificado(t), certificado: c };
    }),
  };
  return [
    base,
    ...propuestos.map((t): GrupoLista => {
      const suyos = certificados.filter((c) => c.tipo === t.id);
      const usados = new Set(suyos.filter((c) => !c.descartado).map((c) => c.ambito));
      return {
        id: t.id,
        titulo: t.plural ?? t.nombre,
        firma: firmaCertificado(t),
        propuesto: true,
        alcance: t.alcance,
        opciones: t.alcance === "municipio" ? municipios.filter((m) => !usados.has(m)) : null,
        filas: suyos.map((c) => ({ id: c.id, nombre: nombreCertificado(t, c.ambito), firma: firmaCertificado(t), certificado: c })),
      };
    }),
  ];
}
