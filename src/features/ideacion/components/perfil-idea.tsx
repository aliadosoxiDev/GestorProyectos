"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, Coins, Layers, ListChecks, MapPin, Scale, Sparkles, Target, Users } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RubberSegment, type RubberSegmentItem } from "@/components/ui/rubber-segment";
import type { EventoIdea, PerfilIdea } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { VisorDocumentoModal } from "@/features/proyectos/components/expediente/visor-documento-modal";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { cn } from "@/lib/utils";
import { quitarCitas, resolverFuentesIdea, type FuenteResuelta, type ReferenciaCitable } from "../domain/citas";
import type { CampoEditable } from "../domain/edicion";
import type { VistaEdicion } from "../reproduccion";
import { PastillasDeFuenteLibre, ProveedorCitasIdea, TextoConCitas } from "./cita-fuente";
import { CampoVivo, OrbeViajero, ProveedorEdicion } from "./edicion-en-vivo";
import { formatoNumero, TARJETA_INTERNA } from "./estilos-perfil";
import { VistaPlanteamiento } from "./vista-planteamiento";
import { VistaClasificacion } from "./vista-clasificacion";
import { VistaPendientes } from "./vista-pendientes";
import { VistaEvidencia } from "./vista-evidencia";

type PestanaPerfil = "planteamiento" | "clasificacion" | "pendientes" | "evidencia";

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
  consultadosEnHilos = [],
  lectura,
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
  /** Documentos del expediente que Hugo leyó en los hilos después de proponer la idea. */
  consultadosEnHilos?: string[];
  lectura?: Extract<EventoIdea, { tipo: "lectura" }>;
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
              lectura={lectura}
              documentos={documentos}
              consultadosEnHilos={consultadosEnHilos}
              onPedirRelectura={onPedirAjusteDeDato}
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
    <div title={detalle} className={cn(TARJETA_INTERNA, "flex min-w-0 flex-col gap-1.5 p-3.5")}>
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
