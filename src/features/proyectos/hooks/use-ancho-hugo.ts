import { useSyncExternalStore } from "react";

const CLAVE = "gestor-proyectos:ancho-hugo:v1";
const INICIAL = 50;
const MINIMO = 25;
const MAXIMO = 75;

let ancho: number | null = null;
const oyentes = new Set<() => void>();

const acotar = (n: number) => Math.min(MAXIMO, Math.max(MINIMO, n));

function leer() {
  if (ancho === null) {
    try {
      const guardado = Number(window.localStorage.getItem(CLAVE));
      ancho = guardado > 0 ? acotar(guardado) : INICIAL;
    } catch {
      ancho = INICIAL;
    }
  }
  return ancho;
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

function fijar(porcentaje: number) {
  ancho = acotar(porcentaje);
  oyentes.forEach((o) => o());
}

/** Se llama al soltar el divisor y no en cada movimiento. */
function guardar() {
  try {
    window.localStorage.setItem(CLAVE, String(Math.round(leer())));
  } catch {
    // Sin almacenamiento el ancho dura lo que dure la página.
  }
}

/** Qué parte del espacio del proyecto ocupa Hugo, en porcentaje. Cada navegador recuerda el suyo. */
export function useAnchoHugo() {
  const valor = useSyncExternalStore(suscribir, leer, () => INICIAL);
  return { ancho: valor, minimo: MINIMO, maximo: MAXIMO, fijar, guardar };
}
