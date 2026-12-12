"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDashed,
  Coins,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  ListChecks,
  MapPin,
  PackageCheck,
  Plus,
  Scale,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MarkdownIA } from "@/components/markdown-ia";
import { RubberSegment, type RubberSegmentItem } from "@/components/ui/rubber-segment";
import type { PerfilIdea } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { VisorDocumentoModal } from "@/features/proyectos/components/visor-documento-modal";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { cn } from "@/lib/utils";
import { quitarCitas, resolverFuentesIdea, type FuenteResuelta, type ReferenciaCitable } from "../citas";
import type { CampoEditable } from "../edicion";
import type { VistaEdicion } from "../reproduccion";
import { PastillasDeFuenteLibre, ProveedorCitasIdea, TextoConCitas } from "./cita-fuente";
import { CampoVivo, OrbeViajero, ProveedorEdicion } from "./edicion-en-vivo";

type PestanaPerfil = "planteamiento" | "clasificacion" | "pendientes" | "evidencia";

const formatoNumero = new Intl.NumberFormat("es-CO");

const TARJETA_INTERNA = "rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.03]";

/**
 * El perfil de la idea con lectura por capas: resumen ejecutivo arriba,
 * pestañas elásticas para explorar el árbol MGA, la clasificación, lo que falta
 * por conseguir y la evidencia consultada.
 */
export function VistaPerfilIdea({
  perfil,
  proyectoId,
  documentos = [],
  biblioteca = [],
  investigacion,
  busquedasWeb = 0,
  documentosOmitidos = [],
  onPedirAjusteDeDato,
  edicion,
}: {
  perfil: PerfilIdea;
  proyectoId?: string;
  documentos?: DocumentoVisor[];
  biblioteca?: ReferenciaCitable[];
  investigacion?: string | null;
  busquedasWeb?: number;
  documentosOmitidos?: string[];
  onPedirAjusteDeDato?: (texto: string) => void;
  /** Campos que Hugo está reescribiendo desde el hilo. Null si no edita. */
  edicion?: VistaEdicion | null;
}) {
  const [pestana, setPestana] = useState<PestanaPerfil>("planteamiento");
  const [indiceVisor, setIndiceVisor] = useState<number | null>(null);
  const [fuenteResaltada, setFuenteResaltada] = useState<number | null>(null);
  const reducir = useReducedMotion();
  const c = perfil.clasificacion;

  const fuentesResueltas = useMemo(
    () => resolverFuentesIdea({ fuentes: perfil.fuentes, documentos, biblioteca }),
    [perfil.fuentes, documentos, biblioteca],
  );

  const abrirFuente = useCallback(
    (fuente: FuenteResuelta) => {
      if (fuente.destino.tipo === "expediente" && proyectoId) {
        setIndiceVisor(fuente.destino.documentoIndice);
        return;
      }
      setPestana("evidencia");
      setFuenteResaltada(fuente.numero);
    },
    [proyectoId],
  );

  // Si Hugo empieza a escribir en un campo de otra pestaña, la vista va hasta allá.
  const activo = edicion?.activo?.campo;
  const contenedor = useRef<HTMLDivElement>(null);
  const [activoPrevio, setActivoPrevio] = useState(activo);
  if (activo !== activoPrevio) {
    setActivoPrevio(activo);
    const destino = activo && Object.hasOwn(PESTANA_DE_CAMPO, activo) ? PESTANA_DE_CAMPO[activo as CampoEditable] : null;
    if (destino) setPestana(destino);
  }

  const modalidadNombre = c.modalidad ? MODALIDADES_PROYECTO[c.modalidad].nombre : null;
  const lineaNombre = c.lineaInversion ? NOMBRES_LINEA_INVERSION[c.lineaInversion] : null;
  const faseNombre = c.fase ? FASES_PROYECTO[c.fase].nombre : null;
  const tipoNombre = c.tipoIntervencion ? TIPOS_INTERVENCION[c.tipoIntervencion].nombre : null;
  const tipologiaNombre = nombreTipologia(c.tipologia);

  const totalPendientes = perfil.soportes.length + perfil.vacios.length;
  const totalEvidencia = perfil.fuentes.length + (investigacion ? 1 : 0);

  const tabs: RubberSegmentItem<PestanaPerfil>[] = [
    {
      value: "planteamiento",
      icon: <Target size={14} />,
      label: "Planteamiento",
    },
    {
      value: "clasificacion",
      icon: <Scale size={14} />,
      label: "Clasificación",
    },
    {
      value: "pendientes",
      icon: <ListChecks size={14} />,
      label: (
        <span className="inline-flex items-center gap-1.5">
          <span>Por conseguir</span>
          {totalPendientes > 0 && (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              {totalPendientes}
            </span>
          )}
        </span>
      ),
    },
    {
      value: "evidencia",
      icon: <BookOpen size={14} />,
      label: (
        <span className="inline-flex items-center gap-1.5">
          <span>Evidencia</span>
          {totalEvidencia > 0 && (
            <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-300">
              {totalEvidencia}
            </span>
          )}
        </span>
      ),
    },
  ];

  return (
    <ProveedorEdicion value={edicion ?? null}>
    <ProveedorCitasIdea
      fuentes={fuentesResueltas}
      documentos={documentos}
      biblioteca={biblioteca}
      onAbrirFuente={abrirFuente}
    >
    <div ref={contenedor} className="relative space-y-6">
      <OrbeViajero contenedor={contenedor} visible={Boolean(edicion && !edicion.cierre)} />
      {/* Cabecera ejecutiva */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            <Sparkles size={12} />
            Perfil MGA
          </span>
          {modalidadNombre && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              {modalidadNombre}
            </span>
          )}
          {faseNombre && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              {faseNombre}
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg leading-snug font-semibold text-slate-900 dark:text-slate-100"><CampoVivo campo="nombre">{perfil.nombre}</CampoVivo></h3>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <CampoVivo campo="resumen"><TextoConCitas texto={perfil.resumen} /></CampoVivo>
          </p>
        </div>

        {/* Tira de métricas clave para escanear en 3 segundos */}
        <dl className="grid gap-2.5 pt-1 sm:grid-cols-2 2xl:grid-cols-4">
          <MetricaClave
            icono={<Users size={15} className="text-blue-600 dark:text-blue-400" />}
            etiqueta="Población"
            valor={perfil.poblacion.cantidad !== null ? `${formatoNumero.format(perfil.poblacion.cantidad)} personas` : "Cifra por confirmar"}
            detalle={perfil.poblacion.fuente ? `Fuente: ${quitarCitas(perfil.poblacion.fuente)}` : quitarCitas(perfil.poblacion.descripcion)}
            pie={perfil.poblacion.cantidad !== null ? <PastillasDeFuenteLibre texto={perfil.poblacion.fuente ?? perfil.poblacion.descripcion} /> : null}
            apagado={perfil.poblacion.cantidad === null}
          />
          <MetricaClave
            icono={<Coins size={15} className="text-emerald-600 dark:text-emerald-400" />}
            etiqueta="Costo estimado"
            valor={perfil.costoEstimado ? perfil.costoEstimado.rango : "Sin estimar"}
            detalle={perfil.costoEstimado ? quitarCitas(perfil.costoEstimado.base) : "Requiere cotizaciones o precios de referencia"}
            pie={perfil.costoEstimado ? <PastillasDeFuenteLibre texto={perfil.costoEstimado.base} /> : null}
            apagado={!perfil.costoEstimado}
          />
          <MetricaClave
            icono={<MapPin size={15} className="text-rose-600 dark:text-rose-400" />}
            etiqueta="Localización"
            valor={<CampoVivo campo="localizacion">{perfil.localizacion}</CampoVivo>}
            detalle={perfil.localizacion}
          />
          <MetricaClave
            icono={<Layers size={15} className="text-violet-600 dark:text-violet-400" />}
            etiqueta="Línea de inversión"
            valor={lineaNombre ?? "Sin proponer"}
            detalle={tipoNombre ?? "Revisa la pestaña Clasificación"}
            apagado={!lineaNombre}
          />
        </dl>
      </div>

      {/* Navegación por vistas */}
      <div className="max-w-full overflow-x-auto pb-1">
        <RubberSegment
          aria-label="Secciones del perfil de la idea"
          items={tabs}
          value={pestana}
          onChange={(valor) => setPestana(valor)}
          size="md"
          radius={12}
          draggable={false}
        />
      </div>

      {/* Contenido de cada pestaña */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={pestana}
          initial={reducir ? { opacity: 1 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducir ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: reducir ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {pestana === "planteamiento" && <VistaPlanteamiento perfil={perfil} />}
          {pestana === "clasificacion" && (
            <VistaClasificacion
              modalidad={modalidadNombre}
              lineaInversion={lineaNombre}
              tipoIntervencion={tipoNombre}
              tipologia={tipologiaNombre}
              fase={faseNombre}
              justificacion={c.justificacion}
            />
          )}
          {pestana === "pendientes" && (
            <VistaPendientes
              soportes={perfil.soportes}
              vacios={perfil.vacios}
              onPedirAjusteDeDato={onPedirAjusteDeDato}
            />
          )}
          {pestana === "evidencia" && (
            <VistaEvidencia
              fuentes={fuentesResueltas}
              resaltada={fuenteResaltada}
              onAbrirFuente={abrirFuente}
              investigacion={investigacion ?? null}
              busquedasWeb={busquedasWeb}
              documentosOmitidos={documentosOmitidos}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {proyectoId && documentos.length > 0 && (
        <VisorDocumentoModal
          proyectoId={proyectoId}
          documentos={documentos}
          indice={indiceVisor}
          onIndiceChange={setIndiceVisor}
        />
      )}
    </div>
    </ProveedorCitasIdea>
    </ProveedorEdicion>
  );
}

/** Pestaña donde se ve cada campo editable. Null si está en la cabecera, que siempre se ve. */
const PESTANA_DE_CAMPO: Record<CampoEditable, PestanaPerfil | null> = {
  nombre: null,
  resumen: null,
  localizacion: null,
  problema: "planteamiento",
  objetivoGeneral: "planteamiento",
  causas: "planteamiento",
  efectos: "planteamiento",
  objetivosEspecificos: "planteamiento",
  alternativa: "planteamiento",
  productos: "planteamiento",
  poblacion: "planteamiento",
  vinculoEmergencia: "planteamiento",
  justificacion: "clasificacion",
};

function MetricaClave({
  icono,
  etiqueta,
  valor,
  detalle,
  pie,
  apagado = false,
}: {
  icono: ReactNode;
  etiqueta: string;
  valor: ReactNode;
  detalle: string;
  pie?: ReactNode;
  apagado?: boolean;
}) {
  return (
    <div title={detalle} className={cn(TARJETA_INTERNA, "flex flex-col justify-between gap-1.5 p-3.5")}>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        {icono}
        <span>{etiqueta}</span>
      </dt>
      <dd className="space-y-1.5">
        <div
          className={cn(
            "line-clamp-2 text-sm leading-snug font-semibold tabular-nums",
            apagado ? "font-normal text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-100",
          )}
        >
          {valor}
        </div>
        {pie}
      </dd>
    </div>
  );
}

function VistaPlanteamiento({ perfil }: { perfil: PerfilIdea }) {
  const textoFuentePoblacion = perfil.poblacion.fuente
    ? quitarCitas(perfil.poblacion.fuente.replace(/,?\s*https?:\/\/[^\s)]+/gi, "").trim())
    : "";

  return (
    <div className="space-y-5">
      {/* Transformación Problema -> Objetivo */}
      <div className="grid items-stretch gap-2.5 md:grid-cols-[1fr_auto_1fr]">
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/45 p-4 dark:border-amber-500/20 dark:bg-amber-950/15">
          <h4 className="text-xs font-semibold tracking-wide text-amber-800 uppercase dark:text-amber-300">Problema central</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="problema"><TextoConCitas texto={perfil.problema} /></CampoVivo>
          </p>
        </div>

        <div className="flex items-center justify-center text-slate-400 dark:text-slate-500" aria-hidden="true">
          <span className="grid size-7 place-items-center rounded-full border border-slate-200 bg-white dark:border-white/10 dark:bg-[#121824]">
            <ArrowRight size={14} className="hidden md:block" />
            <ArrowDown size={14} className="md:hidden" />
          </span>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/15">
          <h4 className="text-xs font-semibold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Objetivo general</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="objetivoGeneral"><TextoConCitas texto={perfil.objetivoGeneral} /></CampoVivo>
          </p>
        </div>
      </div>

      {/* Causas y Efectos */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Causas</h4>
          <ListaNumerada campo="causas" items={perfil.causas} vacio="Sin causas registradas." />
        </div>
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Efectos</h4>
          <ListaNumerada campo="efectos" items={perfil.efectos} vacio="Sin efectos registrados." />
        </div>
      </div>

      {/* Objetivos específicos y Alternativa */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Objetivos específicos</h4>
          <ListaNumerada campo="objetivosEspecificos" items={perfil.objetivosEspecificos} vacio="Sin objetivos específicos." />
        </div>
        <div className={cn(TARJETA_INTERNA, "space-y-3")}>
          <div>
            <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Alternativa propuesta</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              <CampoVivo campo="alternativa"><TextoConCitas texto={perfil.alternativa.descripcion} /></CampoVivo>
            </p>
          </div>
          {perfil.alternativa.productos.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-200/70 pt-3 dark:border-white/10">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Productos y entregables</p>
              <ul className="space-y-1.5">
                {perfil.alternativa.productos.map((producto, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-200">
                    <PackageCheck size={15} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>
                      <CampoVivo campo="productos" indice={i + 1}><TextoConCitas texto={producto} /></CampoVivo>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Población detallada y base de costo */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Población beneficiaria</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="poblacion"><TextoConCitas texto={perfil.poblacion.descripcion} /></CampoVivo>
          </p>
          {perfil.poblacion.cantidad !== null && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {formatoNumero.format(perfil.poblacion.cantidad)} personas
                {textoFuentePoblacion ? `, según ${textoFuentePoblacion}` : ""}
              </span>
              <PastillasDeFuenteLibre texto={perfil.poblacion.fuente ?? perfil.poblacion.descripcion} />
            </div>
          )}
        </div>

        {perfil.costoEstimado && (
          <div className={TARJETA_INTERNA}>
            <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Base del costo estimado</h4>
            <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">{perfil.costoEstimado.rango}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <TextoConCitas texto={perfil.costoEstimado.base} />
            </p>
          </div>
        )}
      </div>

      {perfil.vinculoEmergencia && (
        <div className="rounded-xl border border-violet-200/80 bg-violet-50/45 p-4 dark:border-violet-500/20 dark:bg-violet-950/20">
          <h4 className="text-xs font-semibold tracking-wide text-violet-800 uppercase dark:text-violet-300">Vínculo con la emergencia</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="vinculoEmergencia"><TextoConCitas texto={perfil.vinculoEmergencia} /></CampoVivo>
          </p>
        </div>
      )}

      {perfil.alineacion.length > 0 && (
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Alineación con planes</h4>
          <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {perfil.alineacion.map((a, i) => (
              <li key={i} className="rounded-lg border border-slate-200/70 bg-white p-3 text-sm dark:border-white/10 dark:bg-[#121824]">
                <p className="font-medium text-slate-900 dark:text-slate-100">{quitarCitas(a.instrumento)}</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  <TextoConCitas texto={a.como} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ListaNumerada({ campo, items, vacio }: { campo: CampoEditable; items: string[]; vacio: string }) {
  if (items.length === 0) return <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{vacio}</p>;
  return (
    <ol className="mt-2 space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
            {i + 1}
          </span>
          <span>
            <CampoVivo campo={campo} indice={i + 1}><TextoConCitas texto={item} /></CampoVivo>
          </span>
        </li>
      ))}
    </ol>
  );
}

function VistaClasificacion({
  modalidad,
  lineaInversion,
  tipoIntervencion,
  tipologia,
  fase,
  justificacion,
}: {
  modalidad: string | null;
  lineaInversion: string | null;
  tipoIntervencion: string | null;
  tipologia: string | null;
  fase: string | null;
  justificacion: string;
}) {
  const campos = [
    { nombre: "Modalidad", valor: modalidad },
    { nombre: "Línea de inversión", valor: lineaInversion },
    { nombre: "Tipo de intervención", valor: tipoIntervencion },
    { nombre: "Tipología", valor: tipologia },
    { nombre: "Fase de presentación", valor: fase },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {campos.map((campo) => (
          <div
            key={campo.nombre}
            className={cn(
              "rounded-xl border p-3.5",
              campo.valor
                ? "border-slate-200/80 bg-white dark:border-white/10 dark:bg-white/[0.03]"
                : "border-dashed border-slate-200 bg-slate-50/50 dark:border-white/10 dark:bg-transparent",
            )}
          >
            <dt className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{campo.nombre}</span>
              {campo.valor ? (
                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CircleDashed size={13} className="text-slate-400" />
              )}
            </dt>
            <dd className={cn("mt-1 text-sm", campo.valor ? "font-medium text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500")}>
              {campo.valor ?? "Sin proponer"}
            </dd>
          </div>
        ))}
      </dl>

      <div className={TARJETA_INTERNA}>
        <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Justificación normativa</h4>
        <p className="mt-2 border-l-2 border-blue-500/40 pl-3.5 text-sm leading-relaxed text-slate-700 dark:border-blue-400/40 dark:text-slate-200">
          <CampoVivo campo="justificacion"><TextoConCitas texto={justificacion} /></CampoVivo>
        </p>
      </div>
    </div>
  );
}

function VistaPendientes({
  soportes,
  vacios,
  onPedirAjusteDeDato,
}: {
  soportes: PerfilIdea["soportes"];
  vacios: string[];
  onPedirAjusteDeDato?: (texto: string) => void;
}) {
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [copiado, setCopiado] = useState(false);

  const total = soportes.length + vacios.length;
  const revisados = Object.values(marcados).filter(Boolean).length;
  const porcentaje = total > 0 ? Math.round((revisados / total) * 100) : 0;

  const alternar = (clave: string) => {
    setMarcados((prev) => ({ ...prev, [clave]: !prev[clave] }));
  };

  const copiarLista = async () => {
    const lineas = [
      ...(soportes.length > 0 ? ["Soportes por conseguir:", ...soportes.map((s) => `- ${s.documento} (Expide: ${s.expide})`)] : []),
      ...(vacios.length > 0 ? ["Datos por confirmar:", ...vacios.map((v) => `- ${v}`)] : []),
    ];
    try {
      await navigator.clipboard.writeText(lineas.join("\n"));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      // Sin permiso de portapapeles no se interrumpe la lectura.
    }
  };

  if (total === 0) {
    return (
      <div className={cn(TARJETA_INTERNA, "flex items-center gap-2.5 text-sm text-emerald-700 dark:text-emerald-300")}>
        <CheckCircle2 size={16} />
        <span>No hay soportes ni datos pendientes identificados en esta propuesta.</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200">Lista de verificación personal</span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">
              {revisados} de {total} marcados
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
            <motion.div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
              initial={false}
              animate={{ width: `${porcentaje}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={copiarLista}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          {copiado ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
          {copiado ? "Copiado" : "Copiar lista"}
        </button>
      </div>

      {soportes.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Soportes por conseguir</h4>
          <ul className="space-y-2">
            {soportes.map((s, i) => {
              const clave = `soporte-${i}`;
              const listo = Boolean(marcados[clave]);
              return (
                <li key={clave}>
                  <button
                    type="button"
                    onClick={() => alternar(clave)}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                      listo
                        ? "border-emerald-200/70 bg-emerald-50/40 opacity-75 dark:border-emerald-500/20 dark:bg-emerald-950/15"
                        : "border-slate-200/80 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/20",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                        listo
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 bg-white dark:border-white/20 dark:bg-transparent",
                      )}
                    >
                      {listo && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className={cn("block font-medium text-slate-900 dark:text-slate-100", listo && "line-through")}>
                        {s.documento}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        Lo expide {s.expide}. {s.motivo}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {vacios.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Datos por confirmar</h4>
          <ul className="space-y-2">
            {vacios.map((vacio, i) => {
              const clave = `vacio-${i}`;
              const listo = Boolean(marcados[clave]);
              return (
                <li
                  key={clave}
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-all",
                    listo
                      ? "border-emerald-200/70 bg-emerald-50/40 opacity-75 dark:border-emerald-500/20 dark:bg-emerald-950/15"
                      : "border-slate-200/80 bg-white dark:border-white/10 dark:bg-white/[0.02]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => alternar(clave)}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                        listo
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 bg-white dark:border-white/20 dark:bg-transparent",
                      )}
                    >
                      {listo && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className={cn("text-sm text-slate-800 dark:text-slate-200", listo && "line-through")}>{vacio}</span>
                  </button>
                  {onPedirAjusteDeDato && (
                    <button
                      type="button"
                      onClick={() => onPedirAjusteDeDato(`Confirmar o aclarar este punto: ${vacio}`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
                    >
                      <Plus size={12} />
                      Ajustar
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function VistaEvidencia({
  fuentes,
  resaltada,
  onAbrirFuente,
  investigacion,
  busquedasWeb,
  documentosOmitidos,
}: {
  fuentes: FuenteResuelta[];
  resaltada: number | null;
  onAbrirFuente: (fuente: FuenteResuelta) => void;
  investigacion: string | null;
  busquedasWeb: number;
  documentosOmitidos: string[];
}) {
  const reducir = useReducedMotion();

  useEffect(() => {
    if (!resaltada) return;
    document
      .getElementById(`fuente-perfil-${resaltada}`)
      ?.scrollIntoView({ block: "center", behavior: reducir ? "auto" : "smooth" });
  }, [resaltada, reducir]);

  return (
    <div className="space-y-4">
      {documentosOmitidos.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>No cupieron en la llamada y Hugo no los leyó: {documentosOmitidos.join(", ")}.</span>
        </div>
      )}

      {fuentes.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Fuentes citadas en el perfil</h4>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {fuentes.map((f) => {
              const { destino } = f;
              const activa = resaltada === f.numero;
              const tituloVisible = destino.tipo === "web" ? f.titulo : (f.documento ?? f.titulo);

              return (
                <li
                  key={f.numero}
                  id={`fuente-perfil-${f.numero}`}
                  className={cn(
                    TARJETA_INTERNA,
                    "flex flex-col gap-1.5 p-3.5 text-sm transition-shadow",
                    activa && "ring-2 ring-blue-500/60 dark:ring-blue-400/60",
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-blue-50 text-[11px] font-semibold tabular-nums text-blue-700 ring-1 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25">
                      {f.numero}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        {destino.tipo === "web" ? (
                          <Globe size={14} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        ) : destino.tipo === "biblioteca" ? (
                          <BookOpen size={14} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <FileText size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        )}
                        {destino.tipo === "web" || destino.tipo === "biblioteca" ? (
                          <a
                            href={destino.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
                          >
                            <span className="break-words">{tituloVisible}</span>
                            <ExternalLink size={12} className="shrink-0" />
                          </a>
                        ) : destino.tipo === "expediente" ? (
                          <button
                            type="button"
                            onClick={() => onAbrirFuente(f)}
                            className="inline-flex cursor-pointer items-center gap-1 text-left font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
                          >
                            <span className="break-words">{tituloVisible}</span>
                            <ExternalLink size={12} className="shrink-0" />
                          </button>
                        ) : (
                          <span className="font-medium text-slate-900 dark:text-slate-100">{tituloVisible}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{f.aporta}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {investigacion && (
        <div className={TARJETA_INTERNA}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5 dark:border-white/10">
            <h4 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <Globe size={14} className="text-slate-400" />
              Lo que Hugo encontró en internet
            </h4>
            {busquedasWeb > 0 && (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-600 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
                {busquedasWeb} {busquedasWeb === 1 ? "búsqueda" : "búsquedas"}
              </span>
            )}
          </div>
          <MarkdownIA mode="static" className="mt-3 text-sm">
            {investigacion}
          </MarkdownIA>
        </div>
      )}

      {fuentes.length === 0 && !investigacion && (
        <p className="text-sm text-slate-500 dark:text-slate-400">No se registraron fuentes externas en esta corrida.</p>
      )}
    </div>
  );
}
