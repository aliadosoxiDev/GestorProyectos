"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { GlideSelect } from "@/components/ui/glide-select";
import { RubberSegment } from "@/components/ui/rubber-segment";
import type { Catalogo } from "@/features/catalogos/catalogo";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";

const MODALIDAD_OPCIONES = MODALIDADES.map((m) => ({ value: m, label: MODALIDADES_PROYECTO[m].nombre }));
const OPCION_ITEMS = OPCIONES.map((o) => ({ value: o, label: OPCIONES_VINCULACION[o].nombre }));
const FASE_ITEMS = FASES.map((f) => ({ value: f, label: FASES_PROYECTO[f].nombre }));

export function hrefCatalogo({ modalidad, opcion, fase }: Catalogo) {
  return `/requisitos?${new URLSearchParams({ modalidad, opcion, fase })}`;
}

/** Elige la lista de verificación que se ve. La elección queda en la URL. */
export function SelectorCatalogo({ actual }: { actual: Catalogo }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Mientras llega la página nueva, los controles se quedan en lo elegido.
  const [catalogo, setCatalogo] = useOptimistic(actual);

  const ir = (cambio: Partial<Catalogo>) =>
    startTransition(() => {
      const nuevo = { ...catalogo, ...cambio };
      setCatalogo(nuevo);
      router.push(hrefCatalogo(nuevo));
    });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <GlideSelect
        ariaLabel="Modalidad"
        options={MODALIDAD_OPCIONES}
        value={catalogo.modalidad}
        onChange={(v) => ir({ modalidad: v as Catalogo["modalidad"] })}
        menuWidth={320}
        className="min-w-72"
      />
      <RubberSegment
        aria-label="Opción de vinculación"
        items={OPCION_ITEMS}
        value={catalogo.opcion}
        onChange={(opcion) => ir({ opcion })}
      />
      <RubberSegment aria-label="Fase" items={FASE_ITEMS} value={catalogo.fase} onChange={(fase) => ir({ fase })} />
    </div>
  );
}
