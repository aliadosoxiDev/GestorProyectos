"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { useRealtime } from "inngest/react";
import { OrbeHugo } from "@/components/orbe-hugo";
import type { Ideacion, MensajeHilo, PerfilIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { listoEnVivoSchema } from "@/features/conversaciones/canal";
import { canalHiloIdea, edicionEnVivoSchema } from "../canal";
import { tokenHiloIdea } from "../actions";
import { quitarCitas } from "../citas";
import type { CampoEditable } from "../edicion";
import { mensajesPendientes } from "@/features/conversaciones/mensajes-hilo";
import {
  avanzar,
  clavesEditadas,
  fuenteDeEdicion,
  sincronizar,
  vistaDe,
  type EstadoCampo,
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

/** Cómo se pinta el campo según el momento de la edición. Todos con la misma caja para que el color transite. */
const ESTILO: Record<EstadoCampo, string> = {
  pendiente: "bg-transparent",
  destino: "bg-blue-50/80 dark:bg-blue-500/10",
  seleccion: "bg-blue-200/70 dark:bg-blue-500/35",
  escribiendo: "bg-blue-50/80 dark:bg-blue-500/10",
  hecho: "bg-blue-50/80 dark:bg-blue-500/10",
  cierre: "bg-transparent",
};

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
      className={cn("rounded-sm box-decoration-clone transition-colors duration-700 ease-out", ESTILO[actual.estado])}
    >
      {quitarCitas(actual.texto)}
      {estado === "escribiendo" && (
        <span aria-hidden="true" className="ml-px inline-block h-[1.05em] w-[1.5px] translate-y-[0.18em] bg-blue-500 dark:bg-blue-400" />
      )}
      {conOrbe && <span data-ancla-hugo="" aria-hidden="true" className="inline-block w-0" />}
    </span>
  );
}

/** Resorte del vuelo: suave al viajar entre campos y sin rebote al seguir la escritura. */
const RESORTE = { stiffness: 95, damping: 19, mass: 0.9 };

/**
 * El orbe de Hugo como cursor: entra por el borde derecho (donde está el
 * chat), vuela hasta el campo que va a editar y sigue la escritura.
 */
export function OrbeViajero({ contenedor, visible }: { contenedor: RefObject<HTMLDivElement | null>; visible: boolean }) {
  const x = useSpring(0, RESORTE);
  const y = useSpring(0, RESORTE);

  useEffect(() => {
    const caja = contenedor.current;
    if (!visible || !caja) return;
    const inicio = caja.getBoundingClientRect();
    x.jump(inicio.width - 8);
    y.jump(Math.min(Math.max(window.innerHeight / 2 - inicio.top, 0), inicio.height));

    let id = requestAnimationFrame(function seguir() {
      const ancla = caja.querySelector<HTMLElement>("[data-ancla-hugo]");
      if (ancla) {
        const a = ancla.getBoundingClientRect();
        const c = caja.getBoundingClientRect();
        x.set(a.left - c.left + 6);
        y.set(a.top - c.top + a.height / 2);
      }
      id = requestAnimationFrame(seguir);
    });
    return () => cancelAnimationFrame(id);
  }, [visible, contenedor, x, y]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="orbe-hugo"
          aria-hidden="true"
          style={{ x, y }}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.4, transition: { duration: 0.5 } }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute top-0 left-0 z-20"
        >
          <div className="-translate-y-1/2">
            <OrbeHugo className="size-[18px] shadow-[0_0_0_2px_rgb(255_255_255/0.95),0_6px_16px_rgb(61_127_219/0.45)] dark:shadow-[0_0_0_2px_rgb(18_24_36/0.95),0_6px_16px_rgb(61_127_219/0.55)]" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
