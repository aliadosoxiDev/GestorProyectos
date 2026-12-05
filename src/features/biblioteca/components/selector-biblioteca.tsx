"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { GlideSelect } from "@/components/ui/glide-select";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { FASES, FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { hrefBiblioteca, type FiltroBiblioteca } from "../schemas";

const TODAS = "todas";

const MODALIDAD_OPCIONES = [
  { value: TODAS, label: "Todas las modalidades" },
  ...MODALIDADES.map((m) => ({ value: m, label: MODALIDADES_PROYECTO[m].nombre })),
];
const OPCION_ITEMS = [{ value: TODAS, label: "Todas" }, ...OPCIONES.map((o) => ({ value: o, label: OPCIONES_VINCULACION[o].nombre }))];
const FASE_ITEMS = [{ value: TODAS, label: "Todas" }, ...FASES.map((f) => ({ value: f, label: FASES_PROYECTO[f].nombre }))];

/**
 * Filtra los archivos por modalidad, opción de vinculación y fase. "Todas" no
 * filtra. Cambiar el filtro conserva el documento abierto si sigue aplicando.
 */
export function SelectorBiblioteca({ actual, doc }: { actual: FiltroBiblioteca; doc: string | null }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Mientras llega la página nueva, los controles se quedan en lo elegido.
  const [filtro, setFiltro] = useOptimistic(actual);

  const ir = (cambio: Partial<Record<keyof FiltroBiblioteca, string>>) =>
    startTransition(() => {
      const nuevo = { ...filtro };
      for (const [clave, valor] of Object.entries(cambio)) {
        Object.assign(nuevo, { [clave]: valor === TODAS ? undefined : valor });
      }
      setFiltro(nuevo);
      router.push(hrefBiblioteca(nuevo, doc), { scroll: false });
    });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <GlideSelect
        ariaLabel="Modalidad"
        options={MODALIDAD_OPCIONES}
        value={filtro.modalidad ?? TODAS}
        onChange={(modalidad) => ir({ modalidad })}
        menuWidth={320}
        className="min-w-72"
      />
      <RubberSegment
        aria-label="Opción de vinculación"
        items={OPCION_ITEMS}
        value={filtro.opcion ?? TODAS}
        onChange={(opcion) => ir({ opcion })}
      />
      <RubberSegment aria-label="Fase" items={FASE_ITEMS} value={filtro.fase ?? TODAS} onChange={(fase) => ir({ fase })} />
    </div>
  );
}
