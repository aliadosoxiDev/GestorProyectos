import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Ofrece que el gestor comparta la carpeta por la persona, con un permiso de Google que solo se pide la primera vez. */
export function DarAccesoDrive({ ocupado, dandoAcceso, onDarAcceso }: { ocupado: boolean; dandoAcceso: boolean; onDarAcceso: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Button type="button" size="sm" disabled={ocupado} onClick={onDarAcceso}>
        {dandoAcceso && <Loader2 className="animate-spin" />}
        Dar acceso a Hugo
      </Button>
      <p className="min-w-56 flex-1 text-xs text-muted-foreground">
        Hugo la comparte por ti. La primera vez, Google pedirá permiso sobre todo tu Drive. Solo se usa para compartir la carpeta que elijas.
      </p>
    </div>
  );
}
