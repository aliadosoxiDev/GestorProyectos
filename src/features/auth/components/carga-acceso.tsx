import { Skeleton } from "@/components/ui/skeleton";

export function CargaAcceso({ campos }: { campos: 2 | 3 }) {
  return (
    <>
      <Skeleton className="h-10" />
      <div role="status" className="space-y-3.5">
        <span className="sr-only">Cargando formulario</span>
        {Array.from({ length: campos }, (_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-10.5 rounded-xl" />
          </div>
        ))}
        <Skeleton className="h-11 rounded-xl" />
      </div>
    </>
  );
}
