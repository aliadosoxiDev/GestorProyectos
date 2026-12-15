"use client";

import { GraduationCapIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { OrbeHugo } from "@/components/orbe-hugo";
import { Button } from "@/components/ui/button";
import { GlideSelect } from "@/components/ui/glide-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { LineaInversion } from "@/db/schema";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { aprenderDeDocumento } from "../actions";
import { hrefCriterios } from "../schemas";

const OPCIONES_LINEA = LINEAS_INVERSION.map((l) => ({ value: l, label: NOMBRES_LINEA_INVERSION[l] }));

/**
 * Pide a Hugo que lea un proyecto aprobado de la biblioteca y proponga
 * criterios para una línea de inversión. Solo para quienes administran.
 */
export function AprenderDeDocumento({ documento, titulo, listo }: { documento: string; titulo: string; listo: boolean }) {
  const router = useRouter();
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [linea, setLinea] = useState<LineaInversion | "">("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const enviar = () =>
    iniciar(async () => {
      if (!linea) return setError("Elige la línea de inversión del proyecto.");
      setError(null);
      try {
        const r = await aprenderDeDocumento({ documento, linea });
        if ("error" in r) return setError(r.error);
        router.push(hrefCriterios(linea));
      } catch {
        setError("No se pudo pedir a Hugo. Inténtalo de nuevo.");
      }
    });

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={!listo}
        title={listo ? undefined : "Hugo todavía no tiene el texto de este documento"}
        onClick={() => setAbierto(true)}
      >
        <GraduationCapIcon />
        Aprender de este proyecto
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent className="w-full gap-0 sm:max-w-lg">
          <SheetHeader className="border-b border-slate-100 dark:border-white/10">
            <SheetTitle>Aprender de este proyecto</SheetTitle>
            <SheetDescription>{titulo}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <p className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
              <OrbeHugo animado={false} className="mt-0.5 size-4 shrink-0" />
              <span>
                Hugo lee el proyecto y propone criterios para su línea: requisitos que la lista de chequeo no pide, cómo se
                arma el presupuesto, el cronograma típico y los errores frecuentes. Nada cambia hasta que alguien apruebe la
                propuesta.
              </span>
            </p>
            <div className="space-y-1">
              <label htmlFor={id} className="text-sm font-medium">
                Línea de inversión del proyecto
              </label>
              <GlideSelect
                id={id}
                options={OPCIONES_LINEA}
                value={linea}
                onChange={(v) => setLinea(v as LineaInversion)}
                placeholder="Elige la línea"
                menuWidth={420}
                fullWidth
              />
            </div>
          </div>
          <SheetFooter className="flex-row items-center justify-end border-t border-slate-100 dark:border-white/10">
            {error && <p className="mr-auto text-sm text-destructive">{error}</p>}
            <Button variant="ghost" onClick={() => setAbierto(false)} disabled={pendiente}>
              Cancelar
            </Button>
            <Button onClick={enviar} disabled={pendiente}>
              {pendiente ? "Enviando" : "Pedir a Hugo"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
