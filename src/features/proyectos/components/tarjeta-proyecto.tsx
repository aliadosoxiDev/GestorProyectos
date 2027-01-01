"use client";

import { useDraggable } from "@dnd-kit/core";
import { Folder, GripVertical } from "lucide-react";
import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { cubreVariosDepartamentos, textoCobertura } from "@/features/catalogos/territorios";
import { formatoDiaRelativo } from "@/lib/formato";
import { COLORES_PROYECTO, colorDe } from "../domain/colores";
import { datosDeTarjeta, type DatoTarjeta } from "../domain/datos-tarjeta";
import { rutaEscritorio } from "../domain/escritorio";
import { destinosManuales } from "../domain/estados";
import { coincideFiltro } from "../domain/filtros";
import { codigoProyecto, nombreVisible } from "../domain/identidad";
import { plazoEnCurso } from "../domain/plazos";
import type { ProyectoResumen } from "../types";
import { AccionPendiente } from "./accion-pendiente";
import { IndicadorHugo } from "./indicador-hugo";
import { PlazoRevisionCorto } from "./plazo-revision";
import { idEnlaceProyecto } from "./use-mover-proyecto";

/**
 * Tarjeta del tablero. Toda abre el proyecto y se arrastra con el ratón o,
 * manteniéndola oprimida, con el dedo. Con teclado el foco va al nombre: Enter
 * abre y Espacio la toma.
 */
export function TarjetaProyecto({ proyecto, recienArrastrado }: { proyecto: ProyectoResumen; recienArrastrado: RefObject<boolean> }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: proyecto.id,
    data: { estado: proyecto.estado },
  });
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      onClickCapture={(e) => {
        if (recienArrastrado.current) e.preventDefault();
      }}
      className={`${MARCO} hover:border-slate-300 hover:shadow-sm has-[h3_a:focus-visible]:ring-2 has-[h3_a:focus-visible]:ring-ring dark:hover:border-white/25 ${isDragging ? "opacity-30" : ""}`}
    >
      <Contenido
        proyecto={proyecto}
        nombre={
          <Link
            ref={setActivatorNodeRef}
            id={idEnlaceProyecto(proyecto.id)}
            href={rutaEscritorio(proyecto.id)}
            aria-describedby={attributes["aria-describedby"]}
            title={proyecto.nombre}
            // El enlace cubre toda la tarjeta. La acción pendiente queda por encima.
            className="outline-none [-webkit-touch-callout:none] after:absolute after:inset-0"
          >
            {nombreVisible(proyecto)}
          </Link>
        }
      />
    </article>
  );
}

/** La tarjeta mientras va en el cursor. */
export function TarjetaLevantada({ proyecto }: { proyecto: ProyectoResumen }) {
  return (
    <div className={`${MARCO} cursor-grabbing shadow-lg motion-safe:rotate-1`}>
      <Contenido proyecto={proyecto} nombre={nombreVisible(proyecto)} />
    </div>
  );
}

const MARCO =
  "group @container relative h-full rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600 transition-[border-color,box-shadow] dark:border-white/10 dark:bg-[#141b29] dark:text-slate-400";

function Contenido({ proyecto, nombre }: { proyecto: ProyectoResumen; nombre: ReactNode }) {
  const tonos = COLORES_PROYECTO[colorDe(proyecto)];
  const codigo = codigoProyecto(proyecto);
  const plazo = plazoEnCurso(proyecto);
  const espera = coincideFiltro(proyecto, "esperan");
  const hugo = coincideFiltro(proyecto, "hugo") ? proyecto.actividadHugo : null;
  // Con varios departamentos cuenta cuántos son. Cuáles y quién recibe en cada uno se ve en el detalle.
  const lugar = cubreVariosDepartamentos(proyecto)
    ? `${proyecto.otrosTerritorios.length + 1} departamentos`
    : (proyecto.entidad ?? textoCobertura(proyecto));

  const datos: Record<DatoTarjeta, ReactNode> = {
    lugar: lugar && (
      <span className="line-clamp-2" title={lugar}>
        {lugar}
      </span>
    ),
    // El logo va en el margen, debajo de la carpeta.
    hugo: hugo && <IndicadorHugo actividad={hugo} className="-ml-5 gap-1.5 @max-[11rem]:ml-0" />,
    plazo: plazo && <PlazoRevisionCorto {...plazo} />,
    requisitos: proyecto.requisitosEvaluables > 0 && <Requisitos cumplen={proyecto.requisitosCumplen} total={proyecto.requisitosEvaluables} />,
    documentos: proyecto.documentos > 0 && `${proyecto.documentos} ${proyecto.documentos === 1 ? "documento" : "documentos"}`,
    codigo: codigo && `${codigo.etiqueta} ${codigo.valor}`,
    // Dice cuánto lleva quieto: sobra si algo espera o si Hugo trabaja. A medianoche servidor y navegador pueden no coincidir en "hoy".
    actualizado: !espera && !hugo && (
      <time
        dateTime={new Date(proyecto.updatedAt).toISOString()}
        title={`Actualizado ${formatoDiaRelativo(proyecto.updatedAt)}`}
        className="ml-auto shrink-0"
        suppressHydrationWarning
      >
        <span className="sr-only">Actualizado </span>
        {formatoDiaRelativo(proyecto.updatedAt)}
      </time>
    ),
  };
  const tiene = Object.fromEntries(Object.entries(datos).map(([dato, valor]) => [dato, Boolean(valor)])) as Record<DatoTarjeta, boolean>;
  const elegidos = datosDeTarjeta(proyecto.estado, tiene);
  // La fecha no gasta renglón: va a la derecha del último dato.
  const renglones = elegidos.filter((dato) => dato !== "actualizado");
  const fecha = elegidos.includes("actualizado") && datos.actualizado;

  return (
    <>
      <div className="flex items-start gap-1.5">
        {/* Carpetita del color del proyecto, la misma de la vista de carpetas. */}
        <Folder className="mt-[3px] size-3.5 shrink-0" style={{ color: tonos.fondo, fill: tonos.frente }} aria-hidden />
        <h3 className="line-clamp-3 min-w-0 flex-1 text-sm leading-snug font-medium text-slate-900 dark:text-slate-100">{nombre}</h3>
        {destinosManuales(proyecto.estado).length > 0 && (
          <GripVertical
            // Su sitio queda apartado: el título no salta al pasar el ratón. El margen negativo
            // deja los puntos a la misma distancia del borde que la carpeta.
            className="mt-0.5 -mr-1 size-4 shrink-0 text-slate-400 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 dark:text-slate-500"
            aria-hidden
          />
        )}
      </div>
      {/* En una tarjeta angosta los datos aprovechan también el margen de la carpeta. */}
      <div className="mt-1 space-y-1 pl-5 tabular-nums @max-[11rem]:pl-0">
        {renglones.slice(0, -1).map((dato) => (
          <div key={dato}>{datos[dato]}</div>
        ))}
        <div className="group/ultimo flex flex-wrap items-end gap-x-2">
          {renglones.length > 0 && <div className="max-w-full min-w-0 grow">{datos[renglones[renglones.length - 1]]}</div>}
          {fecha}
        </div>
        <AccionPendiente proyecto={proyecto} className="relative mt-2.5 h-7 rounded-md px-2.5" />
      </div>
    </>
  );
}

function Requisitos({ cumplen, total }: { cumplen: number; total: number }) {
  return (
    <div className="flex items-center gap-2" title="Requisitos que cumple según la última evaluación">
      <span className="shrink-0">
        {cumplen} de {total} requisitos
      </span>
      {/* En una tarjeta angosta cede su sitio a la fecha. */}
      <span className="h-1 max-w-20 min-w-0 flex-1 group-has-[time]/ultimo:@max-[13rem]:hidden overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" aria-hidden>
        <span className={`block h-full rounded-full ${cumplen === total ? "bg-emerald-500" : "bg-cielo-marca"}`} style={{ width: `${(cumplen / total) * 100}%` }} />
      </span>
    </div>
  );
}
