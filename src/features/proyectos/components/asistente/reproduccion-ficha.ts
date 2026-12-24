"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { textoCobertura, textoEntidades } from "@/features/catalogos/territorios";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES_PROYECTO } from "@/features/catalogos/origenes";
import { TIPOLOGIAS } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import {
  avanzar,
  sincronizar,
  vistaDe,
  type FuenteEdicion,
  type Maquina,
  type ObjetivoEdicion,
  type TiemposReproduccion,
  type VistaEdicion,
} from "@/lib/reproduccion-edicion";
import { columnaDe } from "../../domain/estados";
import type { DatosAsistente } from "./formulario";

/** Orden visual de los campos en la ficha del proyecto, de arriba abajo. */
export const CAMPOS_FICHA = [
  "nombre",
  "estado",
  "origen",
  "formuladoPor",
  "modalidad",
  "opcion",
  "fase",
  "lineaInversion",
  "tipoIntervencion",
  "tipologia",
  "bpin",
  "entidad",
  "contribuyente",
  "municipios",
  "descripcion",
] as const;

export type CampoFicha = (typeof CAMPOS_FICHA)[number];

export const TIEMPOS_FICHA: TiemposReproduccion = {
  volando: 650,
  seleccion: 420,
  pausa: 320,
  cierre: 1400,
  espera: 12_000,
};

/** Texto exacto que muestra la ficha para un campo del formulario. */
export function textoVisualCampo(datos: DatosAsistente, campo: CampoFicha): string {
  switch (campo) {
    case "estado":
      return columnaDe(datos.estado).titulo;
    case "origen":
      return datos.origen ? (ORIGENES_PROYECTO[datos.origen]?.nombre ?? "") : "";
    case "formuladoPor":
      return datos.origen === "externo" ? (datos.formuladoPor ?? "") : "";
    case "modalidad":
      return datos.modalidad ? (MODALIDADES_PROYECTO[datos.modalidad]?.nombre ?? "") : "";
    case "opcion":
      return datos.opcion ? (OPCIONES_VINCULACION[datos.opcion]?.nombre ?? "") : "";
    case "fase":
      return datos.fase ? (FASES_PROYECTO[datos.fase]?.nombre ?? "") : "";
    case "lineaInversion":
      return datos.lineaInversion ? (NOMBRES_LINEA_INVERSION[datos.lineaInversion] ?? "") : "";
    case "tipoIntervencion":
      return datos.tipoIntervencion ? (TIPOS_INTERVENCION[datos.tipoIntervencion]?.nombre ?? "") : "";
    case "tipologia":
      return datos.tipologia ? (TIPOLOGIAS[datos.tipologia]?.nombre ?? "") : "";
    case "municipios":
      return textoCobertura(datos);
    case "entidad":
      return textoEntidades(datos);
    default:
      return datos[campo] ?? "";
  }
}

/**
 * Compara la ficha antes y después de una respuesta o lectura de Hugo y
 * devuelve los campos visibles que cambiaron, en orden de lectura.
 */
export function cambiosVisualesFicha(antes: DatosAsistente, despues: DatosAsistente): ObjetivoEdicion<CampoFicha>[] {
  const objetivos: ObjetivoEdicion<CampoFicha>[] = [];
  for (const campo of CAMPOS_FICHA) {
    const textoAntes = textoVisualCampo(antes, campo).trim();
    const textoDespues = textoVisualCampo(despues, campo).trim();
    if (!textoDespues || textoAntes === textoDespues) continue;
    objetivos.push({ campo, indice: null, texto: textoDespues, antes: textoAntes });
  }
  return objetivos;
}

/**
 * Valores ya completados en pantalla mientras el orbe recorre la ficha, para
 * que el contador de progreso y los pendientes avancen al ritmo de Hugo.
 */
export function datosVisiblesFicha(
  datos: DatosAsistente,
  antes: DatosAsistente,
  edicion: VistaEdicion<CampoFicha> | null,
): DatosAsistente {
  if (!edicion) return datos;
  const visibles: DatosAsistente = { ...datos };
  for (const campo of edicion.campos) {
    if (campo.estado === "hecho" || campo.estado === "cierre") continue;
    if (campo.campo === "municipios") {
      visibles.departamento = antes.departamento;
      visibles.municipios = antes.municipios;
      visibles.otrosTerritorios = antes.otrosTerritorios;
    } else {
      (visibles as Record<string, unknown>)[campo.campo] = antes[campo.campo];
    }
  }
  return visibles;
}

/** Anima en cuadros sucesivos cómo Hugo diligencia los campos de `fuente`. */
export function useReproduccionFicha(
  fuente: FuenteEdicion<CampoFicha> | null,
  onTerminar?: () => void,
): VistaEdicion<CampoFicha> | null {
  const reducir = useReducedMotion();
  const [vista, setVista] = useState<VistaEdicion<CampoFicha> | null>(null);
  const maquina = useRef<Maquina<CampoFicha> | null>(null);
  const cuadro = useRef<number | null>(null);
  const terminar = useEffectEvent(() => onTerminar?.());
  const firma = fuente ? JSON.stringify(fuente) : null;

  useEffect(() => {
    if (!firma) {
      if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
      cuadro.current = null;
      maquina.current = null;
      return;
    }
    const actualFuente = JSON.parse(firma) as FuenteEdicion<CampoFicha>;
    maquina.current = sincronizar(maquina.current, actualFuente, () => "", performance.now(), Boolean(reducir));
    if (!maquina.current) {
      if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
      cuadro.current = null;
      terminar();
      return;
    }
    if (cuadro.current !== null) return;
    let dibujada = "";
    const paso = (ahora: number) => {
      const m = maquina.current && avanzar(maquina.current, ahora, TIEMPOS_FICHA);
      maquina.current = m;
      const nueva = m ? vistaDe(m) : null;
      const firmaVista = JSON.stringify(nueva);
      if (firmaVista !== dibujada) {
        dibujada = firmaVista;
        setVista(nueva);
      }
      if (m) {
        cuadro.current = requestAnimationFrame(paso);
      } else {
        cuadro.current = null;
        terminar();
      }
    };
    cuadro.current = requestAnimationFrame(paso);
  }, [firma, reducir]);

  useEffect(
    () => () => {
      if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
      cuadro.current = null;
    },
    [],
  );

  return firma ? vista : null;
}
