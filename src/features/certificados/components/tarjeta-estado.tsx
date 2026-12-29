import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowRight, ChevronDown, CircleAlert, CircleCheck, CirclePause, Clock, FileArchive, FilePlus2, ListChecks } from "lucide-react";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { CLASE_TARJETA_HUGO } from "@/components/hugo/clase-tarjeta";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { ThoughtLine } from "@/components/ui/thought-line";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import { detenerCertificados } from "../actions";
import type { PaqueteCertificados } from "../data/listar-certificados";
import { quitadoQueFalta } from "../domain/control";
import { revisionReciente } from "../domain/estados";
import { cuentasDelPaquete, type Momento } from "../domain/momento";
import { IlustracionPaquete } from "./ilustracion-paquete";
import { BotonRevisarPuntos } from "./lista-certificados";
import { BOTON_PRIMARIO, BOTON_SECUNDARIO } from "./clases-boton";
import { QuitarCertificado, RecargarPagina, RedactarCertificados, RedactarFaltantes } from "./redactar-certificados";

type Cuentas = ReturnType<typeof cuentasDelPaquete>;
type Tono = "alerta" | "listo" | "curso";
type Mensaje = { etiqueta: string; tono: Tono; titulo: string; texto: ReactNode };

export const ANCLA_PROPUESTA = "propuesta-del-paquete";

const ENLACE = "font-medium text-blue-700 hover:underline dark:text-blue-300";
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Hugo compara el paquete completo al terminar: mientras pasa, no es algo que la persona deba resolver. */
const comparando = ({ clave, plan, desactualizado, certificados }: PaqueteCertificados) =>
  !!clave && !!plan?.fichaMaestra && !plan.revision && !desactualizado && revisionReciente(certificados);

function mensajeDe(momento: Momento, paquete: PaqueteCertificados, n: Cuentas, proyectoId: string, tieneDocumentos: boolean): Mensaje {
  const { plan, alcance, desactualizado } = paquete;
  switch (momento) {
    case "preparando":
      return { etiqueta: "Preparando", tono: "curso", titulo: "Hugo está armando el anexo", texto: "Lee el expediente y decide qué documentos van. Podrás revisar la propuesta y marcar los que van antes de generar los Word." };
    case "redactando":
      return { etiqueta: "En curso", tono: "curso", titulo: "Hugo está redactando los documentos", texto: "Lee el expediente una vez por tipo de documento y redacta en paralelo los de varios municipios. Los que termina ya se pueden descargar." };
    case "alcance_por_confirmar":
      return {
        etiqueta: "Por confirmar", tono: "alerta", titulo: "Revisa primero el alcance",
        texto: `Hay un cambio de sedes o cantidades por confirmar en la carpeta Alcance. Resuélvelo antes de preparar o firmar los certificados.${desactualizado ? " Los documentos de ahora ya están desactualizados." : ""}`,
      };
    case "desactualizado": {
      const sinConfirmar = !!plan?.fichaMaestra?.seleccion && !plan.fichaMaestra.seleccion.aprobadas;
      const que = sinConfirmar ? "Esta propuesta usa" : "Estos documentos usan";
      return alcance.cambios.length > 0
        ? {
            etiqueta: "Desactualizado", tono: "alerta", titulo: "Cambió el alcance del proyecto",
            texto: <>{que} las sedes y cantidades anteriores. Prepara otra propuesta antes de firmar o enviar. <Link href={rutaEscritorio(proyectoId, "alcance")} className={ENLACE}>Ver qué cambió</Link></>,
          }
        : { etiqueta: "Desactualizado", tono: "alerta", titulo: "Cambiaron los datos o las fuentes", texto: `${que} datos anteriores. Pudo cambiar el proyecto, la idea, el presupuesto o un archivo que sustenta el paquete. Prepara otra propuesta antes de firmar o enviar.` };
    }
    case "preparacion_fallida":
      return plan?.error === DETENIDO_POR_EL_EQUIPO
        ? { etiqueta: "Detenido", tono: "alerta", titulo: "El equipo detuvo la preparación", texto: "Vuelve a pedirla cuando quieras. Hugo arma otra vez el anexo y la lista de documentos." }
        : { etiqueta: "No terminó", tono: "alerta", titulo: "Hugo no pudo preparar el paquete", texto: plan?.error ?? "La preparación se quedó a medias. Vuelve a pedirla." };
    case "sin_propuesta":
      return n.total > 0
        ? { etiqueta: "Sin propuesta", tono: "alerta", titulo: "Prepara una propuesta para este paquete", texto: "Los documentos anteriores siguen en el expediente, pero falta la propuesta con la que se comprueban las sedes, los datos y la lista." }
        : {
            etiqueta: "Para empezar", tono: "curso", titulo: "Prepara los certificados para la ART",
            texto: tieneDocumentos
              ? "Hugo lee el expediente, arma el anexo de sedes o activos y te dice qué documentos van. Redacta cuando le des el visto bueno."
              : "El expediente está vacío. Hugo redacta con lo que haya, así que sube primero los soportes del proyecto.",
          };
    case "por_confirmar":
      return { etiqueta: "Propuesta", tono: "curso", titulo: "Revisa la propuesta de Hugo", texto: "Hugo ya leyó el expediente. Mira qué sedes entraron al anexo, ajusta la lista y confirma para que se redacten los documentos." };
    case "espera_a_claude":
      return {
        etiqueta: "En espera", tono: "curso", titulo: n.enClaude === 1 ? "Falta 1 documento en Claude" : `Faltan ${n.enClaude} documentos en Claude`,
        texto: "Pídelos en tu conversación de Claude con el nombre del proyecto y recarga esta página para ver lo que llega. Si cambias de idea, Hugo también los puede redactar.",
      };
    case "incompleto":
      return n.detenidos === n.faltan
        ? { etiqueta: "Detenido", tono: "alerta", titulo: `El equipo detuvo la redacción de ${cuantos(n.faltan, "documento", "documentos")}`, texto: "Hugo puede redactar solo los que faltan. Los que ya están listos no cambian." }
        : { etiqueta: "Incompleto", tono: "alerta", titulo: n.faltan === 1 ? "Falta redactar 1 documento" : `Falta redactar ${n.faltan} documentos`, texto: "Hugo puede redactar solo los que faltan. Los que ya están listos no cambian. El motivo de cada uno está en su fila." };
    case "por_revisar":
      if (n.puntos > 0) {
        return {
          etiqueta: "Para revisar", tono: "alerta", titulo: n.puntos === 1 ? "Revisa 1 punto antes de enviar" : `Revisa ${n.puntos} puntos antes de enviar`,
          texto: `Están en ${cuantos(n.documentosConPuntos, "documento", "documentos")}.${n.deFirma > 0 ? ` ${n.deFirma === 1 ? "Hay 1 que impide firmar." : `Hay ${n.deFirma} que impiden firmar.`}` : ""} El paquete se puede descargar mientras los resuelves.`,
        };
      }
      return comparando(paquete)
        ? { etiqueta: "En revisión", tono: "curso", titulo: "Hugo está comparando los documentos", texto: "Revisa que las cifras, los firmantes y los datos del proyecto coincidan en todo el paquete." }
        : { etiqueta: "Para revisar", tono: "alerta", titulo: "Los documentos están, faltan comprobaciones", texto: "Mira abajo lo que queda por confirmar antes de enviar el paquete a la entidad." };
    case "listo":
      return { etiqueta: "Listo", tono: "listo", titulo: "El paquete está listo para enviar", texto: "Hugo no detectó diferencias. Revisa los soportes y el formato. La entidad completa los campos resaltados y retira la nota antes de firmar." };
  }
}

/** Lo que además es cierto del paquete, en una línea por hecho. No repite lo que ya dice el título. */
function hechosDe(momento: Momento, paquete: PaqueteCertificados, n: Cuentas) {
  const { plan, desactualizado, cambiosExpediente } = paquete;
  const hechos: { icono: typeof Clock; texto: ReactNode }[] = [];
  const cerrado = momento === "desactualizado" || momento === "alcance_por_confirmar" || momento === "preparacion_fallida" || momento === "sin_propuesta";
  if (n.total > 0 && momento !== "redactando" && momento !== "listo") hechos.push({ icono: ListChecks, texto: `${n.conWord} de ${n.total} documentos con Word` });
  if (cerrado || momento === "espera_a_claude" || (momento === "incompleto" && n.detenidos !== n.faltan)) {
    if (n.detenidos > 0) hechos.push({ icono: CirclePause, texto: cuantos(n.detenidos, "detenido por el equipo", "detenidos por el equipo") });
    if (n.enClaude > 0 && momento !== "espera_a_claude") hechos.push({ icono: Clock, texto: n.enClaude === 1 ? "1 espera a Claude" : `${n.enClaude} esperan a Claude` });
    if (n.otros > 0) hechos.push({ icono: AlertCircle, texto: cuantos(n.otros, "sin terminar", "sin terminar") });
  }
  if (n.puntos > 0 && momento !== "por_revisar" && momento !== "preparando" && momento !== "redactando" && momento !== "por_confirmar") {
    const puntos = `${cuantos(n.puntos, "punto", "puntos")} por revisar${cerrado ? " de los Word anteriores" : ""}`;
    // Con una propuesta sin confirmar, en el lugar de la lista está el formulario.
    const hayLista = !plan?.fichaMaestra?.seleccion || !!plan.fichaMaestra.seleccion.aprobadas;
    hechos.push({ icono: ListChecks, texto: hayLista ? <BotonRevisarPuntos className={cn(ENLACE, "text-left")}>{puntos}</BotonRevisarPuntos> : puntos });
  }
  if (momento === "por_revisar") {
    const revision = plan?.revision;
    if (revision?.error) hechos.push({ icono: AlertTriangle, texto: "No se pudo completar la revisión automática. Compara los documentos antes de enviarlos." });
    else if (revision && revision.hallazgos.length === 0) hechos.push({ icono: CircleCheck, texto: "Hugo no detectó diferencias entre los documentos" });
    else if (!revision && comparando(paquete) && n.puntos > 0) hechos.push({ icono: Clock, texto: "Hugo está comparando los documentos" });
    else if (!revision && paquete.clave && !comparando(paquete)) hechos.push({ icono: AlertTriangle, texto: "La revisión no terminó. Compara los documentos antes de enviarlos." });
  }
  if (!desactualizado && plan?.fichaMaestra && cambiosExpediente > 0) {
    hechos.push({
      icono: FilePlus2,
      texto: `${cambiosExpediente === 1 ? "Hay 1 archivo nuevo o cambiado" : `Hay ${cambiosExpediente} archivos nuevos o cambiados`} en el expediente. Rehacer un documento los tiene en cuenta. Para que entren en la ficha maestra, prepara otra propuesta.`,
    });
  }
  return hechos;
}

/** Los Word de antes con un anexo que no es el suyo: el ZIP se puede bajar, pero no sirve para enviar. */
function avisoDelZip(momento: Momento, paquete: PaqueteCertificados, n: Cuentas) {
  if (n.enZip === 0) return null;
  if (momento === "por_confirmar") return "El ZIP junta los Word anteriores con el anexo de esta propuesta. No lo uses para firmar ni enviar.";
  return !paquete.plan?.anexo && (momento === "preparacion_fallida" || momento === "sin_propuesta") ? "El ZIP trae los Word anteriores sin el anexo. No lo envíes así." : null;
}

/**
 * Lo primero de la carpeta: en qué va el paquete y qué sigue. Una sola acción
 * principal, la del momento, y debajo lo demás que es cierto a la vez. Los
 * controles antes del envío se leen completos aquí, sin impedir la descarga.
 */
export function TarjetaEstado({
  proyectoId,
  tipos,
  paquete,
  momento,
  tieneDocumentos,
  trabajo,
}: {
  proyectoId: string;
  tipos: readonly string[];
  paquete: PaqueteCertificados;
  momento: Momento;
  tieneDocumentos: boolean;
  /** Lo que Hugo hace en este instante, si está trabajando. */
  trabajo: string;
}) {
  const n = cuentasDelPaquete(paquete.certificados);
  const { etiqueta, tono, titulo, texto } = mensajeDe(momento, paquete, n, proyectoId, tieneDocumentos);
  const activo = momento === "preparando" || momento === "redactando";
  const preparar = momento === "desactualizado" || momento === "preparacion_fallida" || momento === "sin_propuesta";
  const confirmado = !!paquete.plan?.fichaMaestra?.seleccion?.aprobadas;
  // Sin propuesta confirmada todavía no hay un paquete que controlar.
  const bloqueos = !activo && confirmado ? paquete.control.bloqueos : [];
  const hallazgos = !activo ? (paquete.plan?.revision?.hallazgos.filter((h) => !paquete.control.bloqueos.includes(h)) ?? []) : [];
  const devolver = (aviso: string) => {
    const falta = paquete.control.faltantes.find((f) => f.aviso === aviso);
    const quitado = falta && quitadoQueFalta(paquete.certificados, falta);
    return quitado ? <QuitarCertificado proyectoId={proyectoId} certificadoId={quitado.id} quitar={false} /> : null;
  };
  const hechos = hechosDe(momento, paquete, n);
  const avisoZip = avisoDelZip(momento, paquete, n);

  return (
    <section aria-labelledby="estado-del-paquete" className={cn(CLASE_TARJETA_HUGO, "min-w-0 rounded-3xl")}>
      <HaloHugo visible className={activo ? "opacity-40 dark:opacity-80" : "opacity-25 dark:opacity-50"} />
      <p role="status" className="sr-only">{titulo}</p>

      <div className="relative p-5 @xl:p-6">
        <IlustracionPaquete
          tono={tono}
          className="pointer-events-none absolute top-1 right-1 w-24 @lg:w-32 @2xl:top-1/2 @2xl:right-4 @2xl:w-60 @2xl:-translate-y-1/2 dark:opacity-85"
        />
        <div className="relative space-y-3 @2xl:pr-64">
          <div className="flex min-h-14 flex-wrap content-center items-center gap-x-3 gap-y-1.5 pr-24 @lg:pr-32 @2xl:min-h-0 @2xl:pr-0">
            <MarcaHugo />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
              <span
                aria-hidden="true"
                className={cn("size-1.5 rounded-full", tono === "alerta" ? "bg-amber-500" : tono === "listo" ? "bg-emerald-500" : "bg-blue-500", activo && "animate-pulse motion-reduce:animate-none")}
              />
              {etiqueta}
            </span>
          </div>
          <div className="space-y-1.5">
            <h3 id="estado-del-paquete" className="text-xl leading-tight font-semibold tracking-tight text-balance text-slate-900 @2xl:text-2xl dark:text-slate-50">
              {titulo}
            </h3>
            <p className="max-w-[62ch] text-sm leading-relaxed break-words text-slate-600 dark:text-slate-300">{texto}</p>
          </div>

          {activo ? (
            <div className="space-y-3">
              {(paquete.desactualizado || paquete.alcance.porConfirmar) && (
                <Aviso>
                  {paquete.alcance.porConfirmar
                    ? "Hay un cambio de alcance por confirmar. Revísalo antes de firmar estos documentos."
                    : "Los datos o las fuentes cambiaron mientras Hugo trabajaba. No firmes ni envíes estos documentos. Prepara otra propuesta cuando termine."}
                </Aviso>
              )}
              <ThoughtLine label={trabajo} working glyph="sparkle" glyphColor="#cf4931" showTimer collapsible={false} fontSize={14} className="font-medium text-slate-900 dark:text-slate-100" />
              {momento === "redactando" && (
                <div className="flex items-center gap-3">
                  <progress
                    aria-label="Documentos procesados"
                    value={n.procesados}
                    max={n.total}
                    className="h-1.5 min-w-0 flex-1 appearance-none overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10 [&::-moz-progress-bar]:bg-blue-600 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-blue-600"
                  />
                  <span className="shrink-0 text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">{n.procesados} de {n.total} procesados</span>
                </div>
              )}
              <div className="flex"><BotonDetener detener={detenerCertificados.bind(null, proyectoId)} /></div>
            </div>
          ) : (
            <RedactarCertificados proyectoId={proyectoId} principal={preparar} hayPaquete={n.total > 0 || !!paquete.plan?.fichaMaestra} indicacionesPrevias={paquete.plan?.indicaciones ?? null}>
              {momento === "alcance_por_confirmar" && (
                <Link href={rutaEscritorio(proyectoId, "alcance")} className={BOTON_PRIMARIO}>Revisar el alcance <ArrowRight size={14} /></Link>
              )}
              {momento === "por_confirmar" && <a href={`#${ANCLA_PROPUESTA}`} className={BOTON_PRIMARIO}>Revisar la propuesta <ArrowRight size={14} /></a>}
              {momento === "espera_a_claude" && <RecargarPagina />}
              {momento === "incompleto" && <RedactarFaltantes proyectoId={proyectoId} tipos={[...tipos]} faltan={n.faltan} aspecto="principal" />}
              {momento === "por_revisar" && n.puntos > 0 && <BotonRevisarPuntos className={BOTON_PRIMARIO}>{n.puntos === 1 ? "Revisar el punto" : `Revisar los ${n.puntos} puntos`} <ArrowRight size={14} /></BotonRevisarPuntos>}
              {n.enZip > 0 && (
                <a href={`/api/proyectos/${proyectoId}/certificados/paquete`} title="El paquete numerado y en carpetas, como se envía a la entidad" className={momento === "listo" ? BOTON_PRIMARIO : BOTON_SECUNDARIO}>
                  <FileArchive size={14} />
                  {momento === "listo" || momento === "por_revisar" || momento === "incompleto" || momento === "espera_a_claude" ? "Descargar ZIP" : "ZIP anterior"} ({n.enZip} Word)
                </a>
              )}
              {momento === "espera_a_claude" && <RedactarFaltantes proyectoId={proyectoId} tipos={[...tipos]} faltan={n.faltan} aspecto="secundario" etiqueta="Redactar con Hugo" />}
            </RedactarCertificados>
          )}
          {!activo && avisoZip && <Aviso>{avisoZip}</Aviso>}
        </div>
      </div>

      {(hechos.length > 0 || bloqueos.length > 0 || hallazgos.length > 0) && (
        <div className="space-y-3 border-t border-slate-200/70 bg-white/70 px-5 py-3.5 text-xs text-slate-600 @xl:px-6 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
          {hechos.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {hechos.map((h, i) => (
                <li key={i} className="flex min-w-0 items-start gap-1.5">
                  <h.icono size={14} className="mt-px shrink-0 text-slate-400 dark:text-slate-500" aria-hidden />
                  <span className="min-w-0">{h.texto}</span>
                </li>
              ))}
            </ul>
          )}
          {bloqueos.length > 0 && <Lista titulo="Por resolver antes de enviar" puntos={bloqueos} abierta={momento === "por_revisar"} tono="bloqueo" accion={devolver} />}
          {hallazgos.length > 0 && <Lista titulo="Diferencias que encontró la revisión" puntos={hallazgos} abierta={momento === "por_revisar"} tono="aviso" />}
        </div>
      )}
    </section>
  );
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="flex max-w-[62ch] items-start gap-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Lista({ titulo, puntos, abierta, tono, accion }: { titulo: string; puntos: string[]; abierta: boolean; tono: "bloqueo" | "aviso"; accion?: (punto: string) => ReactNode }) {
  return (
    <details className="group" open={abierta}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded font-semibold text-slate-800 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:text-slate-100 [&::-webkit-details-marker]:hidden">
        <CircleAlert size={14} className={cn("shrink-0", tono === "bloqueo" ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400")} aria-hidden />
        {titulo}
        <span className="font-medium tabular-nums text-slate-500 dark:text-slate-400">{puntos.length}</span>
        <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-9 leading-relaxed">
        {puntos.map((p) => {
          const boton = accion?.(p);
          return (
            <li key={p} className="break-words [overflow-wrap:anywhere]">
              {p}
              {boton && <div className="mt-1.5">{boton}</div>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
