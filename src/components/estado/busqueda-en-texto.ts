"use client";

import { useEffect, useState } from "react";

/** Espera desde la última tecla antes de buscar dentro de los documentos. */
const ESPERA_BUSQUEDA_MS = 400;

/** Con menos letras casi todos los documentos coinciden. Con tres ya sirven siglas como MGA o APU. */
const MINIMO_BUSQUEDA_TEXTO = 3;

/**
 * Los documentos cuyo texto coincide con la consulta, por relevancia. Espera a
 * que la persona deje de escribir. `buscar` debe ser estable entre renders.
 */
export function useBusquedaEnTexto<T>(consulta: string, buscar: (consulta: string) => Promise<T[]>) {
  const [resultado, setResultado] = useState<{ consulta: string; coincidencias: T[] | null } | null>(null);
  const activa = consulta.length >= MINIMO_BUSQUEDA_TEXTO;

  useEffect(() => {
    if (!activa) return;
    let vigente = true;
    const espera = setTimeout(() => {
      buscar(consulta).then(
        (coincidencias) => vigente && setResultado({ consulta, coincidencias }),
        () => vigente && setResultado({ consulta, coincidencias: null }),
      );
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [activa, consulta, buscar]);

  const actual = activa && resultado?.consulta === consulta ? resultado : null;
  return { coincidencias: actual?.coincidencias ?? [], buscando: activa && !actual, error: actual !== null && actual.coincidencias === null };
}
