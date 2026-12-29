import { CoberturaExpediente } from "./cobertura-expediente";
import type { CSSProperties, ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  FileText,
  Info,
  Loader2,
  Mail,
  MinusCircle,
  Sparkles,
  XCircle,
} from "lucide-react";
import { EstadoBadge } from "@/components/estado/estado-badge";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { CLASE_TARJETA_HUGO } from "@/components/hugo/clase-tarjeta";
import { HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { MagicBento, type MagicBentoItem } from "@/components/ui/magic-bento";
import type { RiesgoEvaluacion, SeveridadRiesgo } from "@/db/schema";
import { BotonAbrirHugo } from "@/features/proyectos/components/espacio-proyecto";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { detenerEvaluacion } from "../actions";
import { BotonEvaluarHugo } from "./boton-evaluar-hugo";
import { evaluacionEnProceso } from "../domain/estados";
import type { EvaluacionDetalle } from "../types";
import { CORRIDAS_POR_EVALUACION } from "../domain/consolidar";
import { cumplimientoDe } from "../domain/pasos";
import { NOMBRE_ETAPA_REQUISITO } from "@/features/catalogos/exigencia-requisitos";
import { resultadosEnEtapa, etapaDelProyecto, type ContextoExigencia } from "../domain/exigencia";
import { textoPlano } from "../domain/texto-plano";
import { CartaSolicitud } from "./carta-solicitud";
import { TablaRequisitos } from "./tabla-requisitos";
import { TextoIA } from "./texto-ia";

/** Tonos de tarjeta: superficie, borde y color del brillo. */
const TONOS = {
  neutro: {},
  azul: { "--mb-glow-rgb": "37, 99, 235" },
  ambar: {
    "--mb-surface": "linear-gradient(180deg, #fffdf4 0%, #fef8e1 100%)",
    "--mb-edge": "rgba(217, 119, 6, 0.28)",
    "--mb-glow-rgb": "217, 119, 6",
  },
  esmeralda: {
    "--mb-surface": "linear-gradient(180deg, #f8fffb 0%, #ecfdf5 100%)",
    "--mb-edge": "rgba(5, 150, 105, 0.22)",
    "--mb-glow-rgb": "5, 150, 105",
  },
  rosa: {
    "--mb-surface": "linear-gradient(180deg, #fffafa 0%, #fef2f2 100%)",
    "--mb-edge": "rgba(225, 29, 72, 0.22)",
    "--mb-glow-rgb": "225, 29, 72",
  },
} satisfies Record<string, Record<string, string>>;

type Tono = keyof typeof TONOS;

/** Ancla de la carta a la entidad, para llegar a ella desde el resumen. */
const ID_CARTA = "carta-entidad";

/** Acceso a la carta, que queda al final después de la tabla de requisitos. */
function EnlaceCarta() {
  return (
    <a
      href={`#${ID_CARTA}`}
      className="mt-auto inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
    >
      <Mail size={13} />
      Ver carta a la entidad
    </a>
  );
}

/** Solo el color del brillo de un tono, sin cambiar la superficie. */
const brillo = (tono: Tono): CSSProperties =>
  ({ "--mb-glow-rgb": (TONOS[tono] as Record<string, string>)["--mb-glow-rgb"] }) as CSSProperties;

function Encabezado({ icono, titulo, extra }: { icono: ReactNode; titulo: string; extra?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
      {icono}
      <h3>{titulo}</h3>
      {extra && <span className="ml-auto">{extra}</span>}
    </div>
  );
}

const SEVERIDAD: Record<SeveridadRiesgo, { etiqueta: string; punto: string; texto: string }> = {
  alta: { etiqueta: "Alta", punto: "bg-rose-500", texto: "text-rose-700 dark:text-rose-300" },
  media: { etiqueta: "Media", punto: "bg-amber-500", texto: "text-amber-800 dark:text-amber-300" },
  baja: { etiqueta: "Baja", punto: "bg-slate-400", texto: "text-slate-500 dark:text-slate-400" },
};

function RiesgoItem({ riesgo, corridas }: { riesgo: RiesgoEvaluacion; corridas: number }) {
  // El título se detecta sobre el texto sin marcas: el modelo suele ponerlo en negrita.
  const texto = textoPlano(riesgo.descripcion);
  const severidad = riesgo.severidad ? SEVERIDAD[riesgo.severidad] : null;
  const corte = texto.indexOf(":");
  const tieneTitulo = corte > 0 && corte <= 60 && !texto.slice(0, corte).includes("\n");
  const titulo = tieneTitulo ? texto.slice(0, corte + 1) : null;
  const detalle = tieneTitulo ? texto.slice(corte + 1).trimStart() : texto;

  return (
    <li className="flex items-start gap-2.5">
      <span className={`mt-2 size-1.5 shrink-0 rounded-full ${severidad?.punto ?? "bg-amber-500"}`} aria-hidden="true" />
      <span className="min-w-0">
        {titulo && <span className="font-semibold text-slate-900 dark:text-slate-100">{titulo} </span>}
        <span className="text-slate-700 dark:text-slate-300">{detalle}</span>
        {(severidad || riesgo.codigo || (riesgo.corridas !== null && corridas > 1)) && (
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs">
            {severidad && <span className={`font-medium ${severidad.texto}`}>Severidad {severidad.etiqueta.toLowerCase()}</span>}
            {riesgo.codigo && <span className="font-mono text-slate-500 dark:text-slate-400">{riesgo.codigo}</span>}
            {riesgo.corridas !== null && corridas > 1 && (
              <span className="text-slate-500 dark:text-slate-400">
                En {riesgo.corridas} de {corridas} corridas
              </span>
            )}
          </span>
        )}
      </span>
    </li>
  );
}

/** Resultado de la última evaluación: resumen en grilla bento, detalle por requisito y carta. */
export function PanelEvaluacion({
  proyectoId,
  evaluacion,
  contexto,
  tieneDocumentos = true,
}: {
  proyectoId?: string;
  evaluacion?: EvaluacionDetalle;
  /** Etapa y origen del proyecto: deciden qué se exige ya y qué queda pendiente. */
  contexto: ContextoExigencia;
  tieneDocumentos?: boolean;
}) {
  if (!evaluacion) {
    if (!tieneDocumentos) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600 dark:border-white/15 dark:bg-[#121824] dark:text-slate-300">
          <div className="flex items-start gap-3">
            <Sparkles size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
            <p>Disponible cuando subas al menos un documento al expediente.</p>
          </div>
        </div>
      );
    }
    return (
      <div className={`${CLASE_TARJETA_HUGO} flex flex-wrap items-center justify-between gap-4 p-5 text-sm`}>
        <HaloHugo className="opacity-35 dark:opacity-75" />
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <OrbeHugo className="mt-0.5 size-6 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Agente evaluador de Hugo</p>
            <p className="text-slate-600 dark:text-slate-300">
              Todo listo para contrastar los soportes del expediente contra el catálogo de requisitos de la modalidad.
            </p>
          </div>
        </div>
        {proyectoId ? <BotonEvaluarHugo proyectoId={proyectoId} /> : <BotonAbrirHugo etiqueta="Evaluar con Hugo" variante="marca" conOrbe />}
      </div>
    );
  }

  if (evaluacionEnProceso(evaluacion.estado)) return <PanelEnProceso evaluacion={evaluacion} />;

  if (evaluacion.estado === "fallida" && evaluacion.error === DETENIDO_POR_EL_EQUIPO) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#121824]">
        <p className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
          <Info size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
          El equipo detuvo la evaluación antes de terminar. No quedaron resultados.
        </p>
        {proyectoId && <BotonEvaluarHugo proyectoId={proyectoId} />}
      </div>
    );
  }

  if (evaluacion.estado === "fallida") {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
        <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
        <div className="space-y-1">
          <p className="text-sm text-red-800 dark:text-red-200">
            La evaluación falló: {evaluacion.error ?? "ocurrió un error inesperado al procesar el expediente."}
          </p>
          <p className="text-xs text-red-700/80 dark:text-red-300/80">
            Revisa los documentos cargados y vuelve a ejecutar la evaluación.
          </p>
        </div>
      </div>
    );
  }

  return <PanelResultados evaluacion={evaluacion} contexto={contexto} />;
}

function PanelEnProceso({ evaluacion }: { evaluacion: EvaluacionDetalle }) {
  const enCurso = evaluacion.estado === "en_curso";
  const etapas = [
    { nombre: "En cola", estado: enCurso ? "listo" : "activo" },
    { nombre: "Evaluación del agente", estado: enCurso ? "activo" : "pendiente" },
    { nombre: "Revisión humana", estado: "pendiente" },
  ] as const;

  const items: MagicBentoItem[] = [
    {
      id: "proceso-detalle",
      colSpan: 3,
      style: brillo("azul"),
      content: (
        <div className="flex flex-1 flex-col gap-3">
          <Encabezado
            icono={<Loader2 size={15} className="animate-spin text-blue-600 dark:text-blue-400" />}
            titulo="Evaluación en proceso"
            extra={<EstadoBadge estado={evaluacion.estado} />}
          />
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {enCurso
              ? `Hugo busca evidencias por lotes si el expediente es extenso y contrasta los soportes con el catálogo de requisitos. Lo hace ${CORRIDAS_POR_EVALUACION} veces y cada requisito queda con el veredicto en que coincide la mayoría. Puede tardar unos minutos según el tamaño de los soportes.`
              : "La evaluación espera turno en la cola de ejecución."}{" "}
            La vista se actualiza sola al terminar.
          </p>
          <div className="mt-auto flex justify-end">
            <BotonDetener detener={detenerEvaluacion.bind(null, evaluacion.id)} />
          </div>
        </div>
      ),
    },
    {
      id: "proceso-etapas",
      style: brillo("azul"),
      content: (
        <div className="flex flex-1 flex-col gap-3">
          <Encabezado icono={<ClipboardList size={15} className="text-slate-700 dark:text-slate-300" />} titulo="Etapas" />
          <ol className="space-y-2 text-xs">
            {etapas.map((etapa, indice) => (
              <li key={etapa.nombre} className="flex items-center gap-2.5">
                {etapa.estado === "listo" ? (
                  <span className="grid size-4 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                ) : etapa.estado === "activo" ? (
                  <span className="grid size-4 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                    <Loader2 size={10} className="animate-spin" />
                  </span>
                ) : (
                  <span className="grid size-4 shrink-0 place-items-center rounded-full border border-slate-300 text-[10px] font-medium text-slate-400 dark:border-slate-600 dark:text-slate-500">
                    {indice + 1}
                  </span>
                )}
                <span className={etapa.estado === "pendiente" ? "text-slate-400 dark:text-slate-500" : "font-medium text-slate-800 dark:text-slate-200"}>
                  {etapa.nombre}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ),
    },
  ];

  return <MagicBento items={items} rowHeight={120} />;
}

function Conteo({ icono, etiqueta, valor, tenue }: { icono: ReactNode; etiqueta: string; valor: number; tenue?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span className={`flex items-center gap-1.5 ${tenue ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-300"}`}>
        {icono}
        {etiqueta}
      </span>
      <span className={`tabular-nums ${tenue ? "font-medium text-slate-600 dark:text-slate-400" : "font-semibold text-slate-900 dark:text-slate-100"}`}>
        {valor}
      </span>
    </li>
  );
}

function PanelResultados({ evaluacion, contexto }: { evaluacion: EvaluacionDetalle; contexto: ContextoExigencia }) {
  const resultados = resultadosEnEtapa(
    [...evaluacion.resultados].sort((a, b) => a.requisito.orden - b.requisito.orden),
    contexto,
  );
  const { cumplen, parciales, faltan, noAplica, pendientes, evaluables, porcentaje } = cumplimientoDe(resultados);
  const ancho = (n: number) => `${(n / evaluables) * 100}%`;
  const sinConsenso = resultados.filter((r) => r.discrepancias.length > 0).length;

  const tonoCumplimiento: Tono =
    evaluables === 0 ? "neutro" : faltan === 0 && parciales === 0 ? "esmeralda" : cumplen > 0 || parciales > 0 ? "ambar" : "rosa";

  const items: MagicBentoItem[] = [
    {
      id: "cumplimiento",
      colSpan: 4,
      style: brillo(tonoCumplimiento),
      content: (
        <div className="flex flex-1 flex-col gap-3">
          <Encabezado
            icono={<CheckCircle2 size={15} className="text-slate-700 dark:text-slate-300" />}
            titulo="Cumplimiento"
            extra={
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {cumplen}/{evaluables}
              </span>
            }
          />
          {porcentaje === null ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">Ningún requisito del catálogo aplica a este proyecto.</p>
          ) : (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">{porcentaje}%</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">de los requisitos que aplican</span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden="true">
                {cumplen > 0 && <span className="bg-emerald-500" style={{ width: ancho(cumplen) }} />}
                {parciales > 0 && <span className="bg-amber-400" style={{ width: ancho(parciales) }} />}
                {faltan > 0 && <span className="bg-rose-500" style={{ width: ancho(faltan) }} />}
              </div>
            </>
          )}
          <ul className="mt-auto grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-x-8 gap-y-1.5 text-xs">
            <Conteo icono={<CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />} etiqueta="Cumplen" valor={cumplen} />
            <Conteo icono={<AlertTriangle size={13} className="text-amber-600 dark:text-amber-400" />} etiqueta="Parciales" valor={parciales} />
            <Conteo icono={<XCircle size={13} className="text-rose-600 dark:text-rose-400" />} etiqueta="Faltan" valor={faltan} />
            {noAplica > 0 && (
              <Conteo
                icono={<MinusCircle size={13} className="text-slate-400 dark:text-slate-500" />}
                etiqueta="No aplican"
                valor={noAplica}
                tenue
              />
            )}
            {pendientes > 0 && (
              <Conteo icono={<Clock size={13} className="text-slate-400 dark:text-slate-500" />} etiqueta="Pendientes" valor={pendientes} tenue />
            )}
          </ul>
          {pendientes > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pendientes === 1 ? "Un requisito se exige" : `${pendientes} requisitos se exigen`} en una etapa posterior a{" "}
              {NOMBRE_ETAPA_REQUISITO[etapaDelProyecto(contexto.estado)]}. No cuentan en contra todavía, pero sí al declarar el proyecto listo.
            </p>
          )}
          {sinConsenso > 0 && <AvisoSinConsenso cantidad={sinConsenso} corridas={evaluacion.corridas} />}
        </div>
      ),
    },
  ];

  const tieneRiesgos = evaluacion.riesgos.length > 0;
  // El enlace va en la última tarjeta del resumen: riesgos si hay, si no el resumen ejecutivo.
  const enlaceCarta = evaluacion.cartaSolicitud ? <EnlaceCarta /> : null;

  if (evaluacion.resumen) {
    items.push({
      id: "resumen",
      colSpan: tieneRiesgos ? 2 : 4,
      content: (
        <div className="flex flex-1 flex-col gap-2.5">
          <Encabezado icono={<FileText size={15} className="text-slate-700 dark:text-slate-300" />} titulo="Resumen ejecutivo" />
          <TextoIA texto={evaluacion.resumen} className="text-sm leading-relaxed text-slate-700 dark:text-slate-300" />
          {!tieneRiesgos && enlaceCarta}
        </div>
      ),
    });
  }

  if (tieneRiesgos) {
    items.push({
      id: "riesgos",
      colSpan: evaluacion.resumen ? 2 : 4,
      style: brillo("ambar"),
      content: (
        <div className="flex flex-1 flex-col gap-2.5">
          <Encabezado
            icono={<AlertTriangle size={15} className="text-amber-600 dark:text-amber-400" />}
            titulo="Riesgos detectados"
            extra={
              <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                {evaluacion.riesgos.length}
              </span>
            }
          />
          <ul className="space-y-2.5 text-sm leading-relaxed">
            {evaluacion.riesgos.map((riesgo, indice) => (
              // Los riesgos son texto libre del modelo y pueden repetirse.
              <RiesgoItem key={indice} riesgo={riesgo} corridas={evaluacion.corridas} />
            ))}
          </ul>
          {enlaceCarta}
        </div>
      ),
    });
  }

  return (
    <div className="space-y-3">
      <CoberturaExpediente versiones={evaluacion.versiones} />
      {!evaluacion.versiones.some((v) => v.cobertura) && evaluacion.documentosOmitidos.length > 0 && <AvisoOmitidos nombres={evaluacion.documentosOmitidos} />}
      {evaluacion.referenciaOmitida.length > 0 && <AvisoReferenciaOmitida titulos={evaluacion.referenciaOmitida} />}
      {/* La clave por estado repite la entrada solo cuando cambia el resultado, no en cada refresco. */}
      <MagicBento key={`${evaluacion.id}-${evaluacion.estado}`} items={items} intro />

      <TablaRequisitos proyectoId={evaluacion.proyectoId} resultados={resultados} versiones={evaluacion.versiones} />

      {evaluacion.cartaSolicitud && <CartaSolicitud id={ID_CARTA} texto={evaluacion.cartaSolicitud} />}

      {/* Costo y modelo sirven para medir, no para decidir: quedan plegados al final. */}
      <details className="group px-1 text-xs text-slate-500 dark:text-slate-400">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
          <Info size={13} />
          Detalles técnicos
          <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <p className="mt-1.5 flex flex-wrap gap-x-3">
          <span className="font-mono">{evaluacion.modelo ?? "Modelo no registrado"}</span>
          <span className="tabular-nums">{evaluacion.tokensEntrada.toLocaleString("es-CO")} tokens de entrada</span>
          <span className="tabular-nums">{evaluacion.tokensSalida.toLocaleString("es-CO")} de salida</span>
          {evaluacion.tokensCacheLectura > 0 && (
            <span className="tabular-nums">{evaluacion.tokensCacheLectura.toLocaleString("es-CO")} leídos de caché</span>
          )}
        </p>
      </details>
    </div>
  );
}

/** Paso final: la persona decide con el resultado a la vista, o ve lo que ya decidió. */
export function PanelRevision({ evaluacion, contexto }: { evaluacion?: EvaluacionDetalle; contexto: ContextoExigencia }) {
  if (evaluacion?.estado === "esperando_revision") {
    const { cumplen, evaluables } = cumplimientoDe(resultadosEnEtapa(evaluacion.resultados, contexto));
    const riesgos = evaluacion.riesgos.length;
    const sinConsenso = evaluacion.resultados.filter((r) => r.discrepancias.length > 0).length;
    return (
      <div className="space-y-3 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-500/30 dark:bg-[#121824]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              El agente marcó {cumplen} de {evaluables} requisitos como cumplidos
              {riesgos > 0 ? ` y detectó ${riesgos} ${riesgos === 1 ? "riesgo" : "riesgos"}.` : "."}
            </p>
            {sinConsenso > 0 && (
              <p className="text-sm text-amber-800 dark:text-amber-300">
                {sinConsenso === 1
                  ? "En un requisito las corridas no coincidieron. Revísalo antes de decidir."
                  : `En ${sinConsenso} requisitos las corridas no coincidieron. Revísalos antes de decidir.`}
              </p>
            )}
            <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <Check size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Aprobar pasa el proyecto a formulación.</span>
              </li>
              <li className="flex items-start gap-2">
                <XCircle size={14} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>Rechazar lo devuelve a borrador para completar el expediente.</span>
              </li>
            </ul>
          </div>
          <BotonAbrirHugo etiqueta="Decidir con Hugo" variante="marca" conOrbe />
        </div>
      </div>
    );
  }

  if (evaluacion?.estado === "aprobada" || evaluacion?.estado === "rechazada") {
    const aprobada = evaluacion.estado === "aprobada";
    return (
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]">
        <div className="flex items-center gap-2">
          {aprobada ? (
            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
          ) : (
            <XCircle size={16} className="text-rose-600 dark:text-rose-400" />
          )}
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {aprobada
              ? "Evaluación aprobada. El proyecto pasó a formulación."
              : "Evaluación rechazada. Ajusta el expediente y vuelve a evaluarlo."}
          </p>
        </div>
        {evaluacion.comentarioRevision ? (
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-white/5 dark:text-slate-300">
            <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Comentario de revisión</p>
            <p className="whitespace-pre-line leading-relaxed">{evaluacion.comentarioRevision}</p>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">No se registraron comentarios en esta revisión.</p>
        )}
      </div>
    );
  }

  return (
    <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 dark:border-white/15 dark:text-slate-400">
      Cuando el agente termine, aquí apruebas o rechazas su evaluación.
    </p>
  );
}

/** Requisitos en que las corridas del agente no dieron el mismo veredicto. */
function AvisoSinConsenso({ cantidad, corridas }: { cantidad: number; corridas: number }) {
  return (
    <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <AlertCircle size={13} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>
        {cantidad === 1 ? "Un requisito quedó" : `${cantidad} requisitos quedaron`} sin consenso entre las {corridas} corridas del
        agente. Su veredicto es el de la mayoría y conviene revisarlo a mano. Están marcados en el detalle por requisito.
      </span>
    </p>
  );
}

/** Documentos que no cupieron en la llamada: el agente sabe que existen, pero no los leyó. */
function AvisoOmitidos({ nombres }: { nombres: string[] }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="space-y-1">
        <p>
          {nombres.length === 1 ? "Un documento no cupo y el agente no lo leyó" : `${nombres.length} documentos no cupieron y el agente no los leyó`}:{" "}
          <span className="font-medium">{nombres.join(", ")}</span>.
        </p>
        <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
          Los requisitos que dependen de ellos quedan sin verificar. Divide esos archivos o quita los que no sean soportes del proyecto, y vuelve a evaluar.
        </p>
      </div>
    </div>
  );
}

/** Normativa y formatos que no cupieron: el agente evaluó sin ellos y puede exigir de más o de menos. */
function AvisoReferenciaOmitida({ titulos }: { titulos: string[] }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="space-y-1">
        <p>
          {titulos.length === 1
            ? "Una pieza de la biblioteca de referencia no cupo y el agente evaluó sin ella"
            : `${titulos.length} piezas de la biblioteca de referencia no cupieron y el agente evaluó sin ellas`}
          : <span className="font-medium">{titulos.join(", ")}</span>.
        </p>
        <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
          El modelo tiene poco contexto para esta evaluación. Los veredictos que dependen de esa norma son menos confiables. Usa un modelo con más contexto y vuelve a evaluar.
        </p>
      </div>
    </div>
  );
}
