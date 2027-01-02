"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Un valor que se copia para pegarlo en otra parte. Si el navegador no deja copiar, el texto se selecciona entero con un clic. */
export function DatoParaCopiar({ nombre, valor }: { nombre: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!copiado) return;
    const espera = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(espera);
  }, [copiado]);

  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-1.5 pl-3 dark:border-white/10 dark:bg-white/5">
      <code className="min-w-0 flex-1 font-mono text-[0.8rem] wrap-anywhere text-slate-800 select-all dark:text-slate-200">{valor}</code>
      <Button
        size="sm"
        variant="outline"
        aria-label={`Copiar ${nombre}`}
        onClick={() => void navigator.clipboard.writeText(valor).then(() => setCopiado(true), () => setCopiado(false))}
      >
        {copiado ? <CheckIcon /> : <CopyIcon />}
        {copiado ? "Copiado" : "Copiar"}
      </Button>
      <span role="status" className="sr-only">
        {copiado ? "Copiado" : ""}
      </span>
    </div>
  );
}
