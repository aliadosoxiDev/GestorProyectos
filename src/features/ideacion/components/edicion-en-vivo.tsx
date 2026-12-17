"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { useRealtime } from "inngest/react";
import { ESTILO_CAMPO_VIVO, OrbeViajero } from "@/components/hugo/orbe-viajero";
import type { Ideacion, MensajeHilo, PerfilIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { listoEnVivoSchema } from "@/features/conversaciones/canal";
import { canalHiloIdea, edicionEnVivoSchema } from "../canal";
import { tokenHiloIdea } from "../actions";
import { quitarCitas } from "../domain/citas";
import type { CampoEditable } from "../domain/edicion";
import { mensajesPendientes } from "@/features/ideacion/mensajes-hilo";
import {
  avanzar,
  clavesEditadas,
  fuenteDeEdicion,
  sincronizar,
  vistaDe,
  type FuenteEdicion,
  type Maquina,
  type VistaEdicion,
} from "../reproduccion";

const TOPICOS = ["edicion", "listo"] as const;
const SIN_CAMBIOS = { cambios: [], listo: false };

/** Lo que Hugo va escribiendo en el perfil mientras contesta `mensajeId`. Sin mensaje pendiente no se suscribe. */
function useCambiosEnVivo(ideacionId: string, mensajeId: string | null) {
  const canal = useMemo(() => canalHiloIdea(ideacionId), [ideacionId]);
  const token = useCallback(() => tokenHiloIdea(ideacionId), [ideacionId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 20, enabled: mensajeId !== null });
  if (!mensajeId) return SIN_CAMBIOS;

  let cambios: { campo: string; indice: number | null; texto: string }[] = [];
  let listo = false;
  for (const m of messages.all) {
    if (m.topic === "edicion") {
      const dato = edicionEnVivoSchema.safeParse(m.data);
      if (dato.success && dato.data.mensajeId === mensajeId) cambios = dato.data.cambios;
    } else if (m.topic === "listo") {
      listo ||= listoEnVivoSchema.safeParse(m.data).data?.mensajeId === mensajeId;
    }
  }
  return { cambios, listo };
}

/**
 * La edición de Hugo como se ve en la ficha: arranca con lo que escribe en
 * vivo (o con su respuesta guardada, si llegó antes) y la anima a su ritmo
 * aunque el modelo la haya mandado de golpe. Null si no hay edición.
 */
export function useReproduccionEdicion({
  ideacionId,
  perfil,
  mensajes,
  estado,
}: {
  ideacionId: string;
  perfil: PerfilIdea;
  /** Lo que se habló sobre esta versión en todos los hilos, en orden. */
  mensajes: MensajeHilo[];
  estado: Ideacion["estado"];
}): VistaEdicion | null {
  // Hugo contesta de a un mensaje por proyecto: el más antiguo sin respuesta es el que está contestando.
  const pendiente = estado === "esperando_revision" ? (mensajesPendientes(mensajes)[0]?.id ?? null) : null;
  const enVivo = useCambiosEnVivo(ideacionId, pendiente);
  // Las ediciones que ya estaban al abrir la página no se vuelven a animar.
  const [vistas] = useState(() => new Set(clavesEditadas(mensajes)));
  const fuente = fuenteDeEdicion({ mensajes, vistas, pendiente, enVivo });
  const firma = fuente ? JSON.stringify(fuente) : null;

  const reducir = useReducedMotion();
  const [vista, setVista] = useState<VistaEdicion | null>(null);
  const maquina = useRef<Maquina | null>(null);
  const cuadro = useRef<number | null>(null);
  const perfilAntes = useRef(perfil);
  useEffect(() => {
    // El texto anterior sale del perfil que había antes de la edición.
    if (!maquina.current) perfilAntes.current = perfil;
  });

  useEffect(() => {
    if (!firma) return;
    maquina.current = sincronizar(maquina.current, JSON.parse(firma) as FuenteEdicion, perfilAntes.current, performance.now(), Boolean(reducir));
    if (cuadro.current !== null) return;
    let dibujada = "";
    const paso = (ahora: number) => {
      const m = maquina.current && avanzar(maquina.current, ahora);
      maquina.current = m;
      // Solo se vuelve a dibujar si cambió algo visible, no en cada cuadro.
      const nueva = m ? vistaDe(m) : null;
      const firmaVista = JSON.stringify(nueva);
      if (firmaVista !== dibujada) {
        dibujada = firmaVista;
        setVista(nueva);
      }
      cuadro.current = m ? requestAnimationFrame(paso) : null;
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

  return vista;
}

const Contexto = createContext<VistaEdicion | null>(null);

export const ProveedorEdicion = Contexto.Provider;

/**
 * Texto de un campo del perfil. Mientras Hugo lo edita, muestra el texto
 * anterior, luego seleccionado, y después lo que va escribiendo, con un ancla
 * al final que sigue su orbe.
 */
export function CampoVivo({ campo, indice = null, children }: { campo: CampoEditable; indice?: number | null; children: ReactNode }) {
  const vista = useContext(Contexto);
  const reducir = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const actual = vista?.campos.find((c) => c.campo === campo && c.indice === indice);
  const estado = actual?.estado;

  // Cuando el orbe sale hacia este campo, la vista lo acompaña.
  useEffect(() => {
    if (estado === "destino") ref.current?.scrollIntoView({ block: "center", behavior: reducir ? "auto" : "smooth" });
  }, [estado, reducir]);

  if (!actual) return <>{children}</>;
  const conOrbe = estado === "destino" || estado === "seleccion" || estado === "escribiendo";
  return (
    <span
      ref={ref}
      aria-busy={conOrbe}
      className={cn("rounded-sm box-decoration-clone transition-colors duration-700 ease-out", ESTILO_CAMPO_VIVO[actual.estado])}
    >
      {quitarCitas(actual.texto)}
      {estado === "escribiendo" && (
        <span aria-hidden="true" className="ml-px inline-block h-[1.05em] w-[1.5px] translate-y-[0.18em] bg-blue-500 dark:bg-blue-400" />
      )}
      {conOrbe && <span data-ancla-hugo="" aria-hidden="true" className="inline-block w-0" />}
    </span>
  );
}

export { OrbeViajero };
