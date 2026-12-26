"use client";

import { useEffect, useState } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { revisarDriveAlAbrir } from "../actions";

/** Cuánto se espera el resultado: cada refresco repite las consultas de la página. */
const ESPERA_MAXIMA_MS = 60_000;

/**
 * Al abrir el proyecto pide revisar la carpeta de Drive, para no trabajar con
 * lo que había en la última revisión. Refresca la página hasta que termine.
 */
export function RevisarDriveAlAbrir({ proyectoId, actualizadaEn }: { proyectoId: string; actualizadaEn: string }) {
  /** La fecha de la carpeta al pedir la revisión: cuando cambia, ya terminó. */
  const [esperandoDesde, setEsperandoDesde] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    let reloj: number | undefined;
    revisarDriveAlAbrir(proyectoId)
      .then((desde) => {
        if (!vigente || !desde) return;
        setEsperandoDesde(desde);
        reloj = window.setTimeout(() => setEsperandoDesde(null), ESPERA_MAXIMA_MS);
      })
      // Es un adelanto: si falla, la revisión programada trae los cambios.
      .catch((err: unknown) => console.warn("No se pudo pedir la revisión de Drive:", err));
    return () => {
      vigente = false;
      window.clearTimeout(reloj);
    };
  }, [proyectoId]);

  return <AutoRefresco activo={esperandoDesde !== null && esperandoDesde === actualizadaEn} cadaMs={10_000} />;
}
