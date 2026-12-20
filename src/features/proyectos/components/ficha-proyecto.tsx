import { Blocks, Briefcase, Building2, CalendarCheck, FileBadge, Hammer, Handshake, Hash, Info, Layers, MapPin, Milestone, Route } from "lucide-react";
import type { ReactNode } from "react";
import { EstadoBadge } from "@/components/estado/estado-badge";
import { formatoFechaCorta } from "@/lib/formato";
import { colorDe } from "../domain/colores";
import { textoMunicipios } from "@/features/catalogos/divipola";
import { estadoConEtapa } from "../domain/estados";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { nombreTentativo } from "../domain/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES_PROYECTO } from "@/features/catalogos/origenes";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { tipologiasDe } from "@/features/catalogos/tipologias";
import type { ProyectoDetalle } from "../types";
import { AccionesProyecto } from "./acciones-proyecto";
import { CabeceraPlegable } from "./cabecera-plegable";
import { DescripcionPlegable } from "./descripcion-plegable";
import { EditarDatosRegistro } from "./editar-datos-registro";
import { SelectorColor } from "./selector-color";
import { SelectorTipologia } from "./selector-tipologia";

/** `pie` va debajo de la ficha y queda visible aunque se pliegue. */
export function FichaProyecto({ proyecto, pie }: { proyecto: ProyectoDetalle; pie?: ReactNode }) {
  const ubicacion = [textoMunicipios(proyecto.departamento, proyecto.municipios), proyecto.departamento].filter(Boolean).join(", ");
  // Con varios municipios el texto los cuenta: el detalle los nombra al pasar el cursor.
  const detalleUbicacion = proyecto.municipios.length > 1 ? `Municipios: ${proyecto.municipios.join(", ")}` : "Ubicación";
  const datos: { icono: ReactNode; etiqueta: string; valor: ReactNode; detalle?: string }[] = [
    ...(proyecto.entidad ? [{ icono: <Building2 size={13} />, etiqueta: "Entidad territorial beneficiaria", valor: proyecto.entidad }] : []),
    ...(proyecto.contribuyente ? [{ icono: <Briefcase size={13} />, etiqueta: "Contribuyente", valor: proyecto.contribuyente }] : []),
    ...(proyecto.origen
      ? [
          {
            icono: <Route size={13} />,
            etiqueta: "Origen",
            valor: proyecto.formuladoPor ? `${ORIGENES_PROYECTO[proyecto.origen].nombre}, lo formuló ${proyecto.formuladoPor}` : ORIGENES_PROYECTO[proyecto.origen].nombre,
          },
        ]
      : []),
    ...(ubicacion ? [{ icono: <MapPin size={13} />, etiqueta: "Ubicación", valor: ubicacion, detalle: detalleUbicacion }] : []),
    ...(proyecto.modalidad ? [{ icono: <FileBadge size={13} />, etiqueta: "Modalidad", valor: MODALIDADES_PROYECTO[proyecto.modalidad].nombre }] : []),
    ...(proyecto.opcion ? [{ icono: <Handshake size={13} />, etiqueta: "Opción de vinculación", valor: OPCIONES_VINCULACION[proyecto.opcion].nombre }] : []),
    ...(proyecto.fase ? [{ icono: <Milestone size={13} />, etiqueta: "Fase de presentación", valor: FASES_PROYECTO[proyecto.fase].nombre }] : []),
    ...(proyecto.lineaInversion
      ? [{ icono: <Layers size={13} />, etiqueta: "Línea de inversión", valor: NOMBRES_LINEA_INVERSION[proyecto.lineaInversion] }]
      : []),
    ...(proyecto.tipoIntervencion
      ? [{ icono: <Hammer size={13} />, etiqueta: "Tipo de intervención", valor: TIPOS_INTERVENCION[proyecto.tipoIntervencion].nombre }]
      : []),
    ...(proyecto.lineaInversion && tipologiasDe(proyecto.lineaInversion).length > 0
      ? [
          {
            icono: <Blocks size={13} />,
            etiqueta: "Tipología del Anexo 1",
            valor: <SelectorTipologia proyectoId={proyecto.id} linea={proyecto.lineaInversion} tipologia={proyecto.tipologia} />,
          },
        ]
      : []),
    ...(proyecto.bpin ? [{ icono: <Hash size={13} />, etiqueta: "BPIN", valor: proyecto.bpin }] : []),
    ...(proyecto.radicadoEn
      ? [{ icono: <CalendarCheck size={13} />, etiqueta: "Radicado", valor: `Radicado el ${formatoFechaCorta(proyecto.radicadoEn)}` }]
      : []),
  ];

  const mostrarDescripcion =
    proyecto.estado === "ideacion" &&
    proyecto.descripcion &&
    proyecto.descripcion.trim().toLowerCase() !== proyecto.nombre.trim().toLowerCase();

  return (
    <CabeceraPlegable
      pie={pie}
      icono={<SelectorColor proyectoId={proyecto.id} color={colorDe(proyecto)} />}
      tituloCompacto={proyecto.nombre}
      titulo={
        <h1 className="min-w-0 text-[21px] leading-[1.3] font-semibold tracking-[-0.015em] text-balance text-slate-900 dark:text-white">
          {proyecto.nombre}
        </h1>
      }
      detalle={
        // Alineado con el inicio del título (ancho del icono 28px + separación 12px / 14px).
        <div className="space-y-2.5 pt-2.5 pl-10 sm:pl-[42px]">
          {nombreTentativo(proyecto) && (
            <p className="inline-flex items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Info size={12} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <span>Nombre tentativo. La MGA asigna el definitivo y el BPIN al registrar el proyecto.</span>
            </p>
          )}
          <dl className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] leading-5 text-slate-600 dark:text-slate-300">
            {datos.map((d) => (
              <div key={d.etiqueta} title={d.detalle ?? d.etiqueta} className="inline-flex max-w-full items-center gap-x-1.5">
                <dt className="shrink-0 text-slate-400 dark:text-slate-500">
                  {d.icono}
                  <span className="sr-only">{d.etiqueta}</span>
                </dt>
                <dd className="truncate">{d.valor}</dd>
              </div>
            ))}
          </dl>
          {mostrarDescripcion && proyecto.descripcion && <DescripcionPlegable texto={proyecto.descripcion} />}
        </div>
      }
      acciones={
        <>
          <EditarDatosRegistro
            proyectoId={proyecto.id}
            nombre={proyecto.nombre}
            bpin={proyecto.bpin}
            contribuyente={proyecto.contribuyente}
            radicadoEn={proyecto.radicadoEn}
            mostrarRadicacion={proyecto.radicadoEn !== null || ["radicado", "aprobado", "rechazado"].includes(proyecto.estado)}
          />
          <EstadoBadge estado={proyecto.estado} etiqueta={estadoConEtapa(proyecto.estado)} />
          <AccionesProyecto proyectoId={proyecto.id} nombre={proyecto.nombre} color={colorDe(proyecto)} />
        </>
      }
    />
  );
}
