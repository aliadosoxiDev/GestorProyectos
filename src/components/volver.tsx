"use client";

import { ArrowLeftIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  actualizarRastro,
  CLAVE_RASTRO,
  leerRastro,
  mostrarVolver,
  olvidarRuta,
  RUTA_PADRE,
  rutaAnterior,
} from "@/lib/navegacion-atras";

// Una carga completa de documento (enlace directo, iniciar o cerrar sesión)
// empieza un rastro nuevo: el guardado puede ser de otra sesión y el historial
// del navegador ya no coincide con él. Recargar o ir atrás en el navegador lo conservan.
let cargaRevisada = false;

function rastroGuardado() {
  try {
    if (!cargaRevisada) {
      cargaRevisada = true;
      const tipo = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (tipo?.type === "navigate") return [];
    }
    return leerRastro(window.sessionStorage.getItem(CLAVE_RASTRO));
  } catch {
    // Sin almacenamiento el botón funciona igual con la ruta padre.
    return [];
  }
}

/**
 * Para la página que se va a reemplazar con `router.replace`: sin esto el
 * rastro la conserva como anterior y el botón volvería a una entrada que ya
 * no está en el historial.
 */
export function olvidarRutaActual(ruta: string) {
  try {
    const rastro = leerRastro(window.sessionStorage.getItem(CLAVE_RASTRO));
    window.sessionStorage.setItem(CLAVE_RASTRO, JSON.stringify(olvidarRuta(rastro, ruta)));
  } catch {
    // Sin almacenamiento no hay rastro que corregir.
  }
}

/** Botón de volver de la barra superior. */
export function Volver() {
  const ruta = usePathname();
  const router = useRouter();

  // Solo actualiza el rastro guardado. El destino se decide al hacer clic.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(CLAVE_RASTRO, JSON.stringify(actualizarRastro(rastroGuardado(), ruta)));
    } catch {
      // Modo privado o sin cuota: el botón usa la ruta padre.
    }
  }, [ruta]);

  if (!mostrarVolver(ruta)) return null;

  const volver = () => {
    if (rutaAnterior(rastroGuardado(), ruta)) router.back();
    else router.push(RUTA_PADRE);
  };

  return (
    <Button variant="ghost" size="icon-sm" aria-label="Volver" title="Volver" onClick={volver}>
      <ArrowLeftIcon />
    </Button>
  );
}
