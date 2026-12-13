import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("motion-safe:animate-pulse rounded-md bg-slate-200 dark:bg-white/10", className)}
      {...props}
    />
  )
}

export { Skeleton }

export function Lineas({ anchos }: { anchos: string[] }) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      {anchos.map((ancho, i) => (
        <Skeleton key={i} className="h-3" style={{ width: ancho }} />
      ))}
    </div>
  )
}

export function Filas({ cantidad, icono = false }: { cantidad: number; icono?: boolean }) {
  return Array.from({ length: cantidad }, (_, i) => (
    <div key={i} className="flex items-start gap-3 px-4 py-3">
      {icono && <Skeleton className="size-8 rounded-lg" />}
      <Lineas anchos={[["78%", "92%", "65%"][i % 3], "43%"]} />
    </div>
  ))
}

export function PanelCarga({ children, className, ...props }: React.ComponentProps<"div">) {
  return (
    <div {...props} className={cn("overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#121824]", className)}>
      {children}
    </div>
  )
}

export function TextoCarga() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <Skeleton className="h-5 w-3/5" />
      {[1, 2, 3, 4].map((i) => (
        <Lineas key={i} anchos={["94%", "99%", "90%", "97%", i % 2 ? "54%" : "75%"]} />
      ))}
    </div>
  )
}

export function CargaDocumento({ etiqueta = "Cargando documento", imagen = false }: { etiqueta?: string; imagen?: boolean }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-0 z-10 overflow-hidden bg-white dark:bg-[#101622]">
      <span className="sr-only">{etiqueta}</span>
      {imagen ? <Skeleton className="absolute inset-[10%] rounded-xl" /> : <TextoCarga />}
    </div>
  )
}
