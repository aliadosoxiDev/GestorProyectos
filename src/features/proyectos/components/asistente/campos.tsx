import { useId } from "react";
import { Check, Info } from "lucide-react";
import { OrbeOxia } from "@/components/orbe-oxia";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Opciones excluyentes como tarjetas con nombre, botón de información bajo demanda
 * e indicador visual de selección.
 */
export function CampoTarjetas<T extends string>({
  nombre,
  etiqueta,
  opciones,
  valor,
  onCambio,
  errores,
  marca,
  className,
}: {
  nombre: string;
  etiqueta: string;
  opciones: { valor: T; nombre: string; descripcion: string }[];
  valor: T | "";
  onCambio: (valor: T) => void;
  errores?: string[];
  /** Fuente con que lo llenó Hugo, si lo llenó él. */
  marca?: string;
  /** Columnas de la cuadrícula. */
  className?: string;
}) {
  const grupoId = useId();
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{etiqueta}</legend>
      <div role="radiogroup" aria-invalid={errores ? true : undefined} className={`grid gap-3 ${className ?? ""}`}>
        {opciones.map((o) => {
          const elegida = valor === o.valor;
          const inputId = `${grupoId}-${o.valor}`;
          return (
            <div
              key={o.valor}
              className={`relative flex h-full items-center justify-between gap-2.5 rounded-lg border px-3.5 py-3 text-sm transition-colors has-[>input:focus-visible]:ring-3 has-[>input:focus-visible]:ring-ring/50 ${
                elegida
                  ? "border-azul-marca bg-azul-marca/5 dark:border-azul-claro-marca dark:bg-azul-claro-marca/10"
                  : errores
                    ? "border-destructive"
                    : "border-input hover:bg-slate-50 dark:hover:bg-white/5"
              }`}
            >
              <input
                id={inputId}
                type="radio"
                name={nombre}
                value={o.valor}
                checked={elegida}
                onChange={() => onCambio(o.valor)}
                className="sr-only"
              />
              <label
                htmlFor={inputId}
                className="min-w-0 flex-1 cursor-pointer font-medium leading-snug text-slate-900 after:absolute after:inset-0 after:content-[''] dark:text-slate-100"
              >
                {o.nombre}
              </label>
              <div className="relative z-10 flex shrink-0 items-center gap-2">
                <InfoAyuda titulo={o.nombre} descripcion={o.descripcion} />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none grid size-4 shrink-0 place-items-center rounded-full border transition-colors ${
                    elegida
                      ? "border-azul-marca bg-azul-marca text-white dark:border-azul-claro-marca dark:bg-azul-claro-marca dark:text-slate-950"
                      : "border-slate-300 dark:border-white/25"
                  }`}
                >
                  {elegida && <Check size={11} strokeWidth={3} />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </fieldset>
  );
}

/** Indica que el campo lo llenó Hugo y de qué documento lo sacó. Desaparece al editarlo. */
export function MarcaHugo({ fuente }: { fuente: string | undefined }) {
  if (fuente === undefined) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      <OrbeOxia animado={false} className="size-3.5" />
      <span className="truncate">{fuente ? `Lo llenó Hugo. Fuente: ${fuente}` : "Lo llenó Hugo"}</span>
    </p>
  );
}

/** Botón de información que muestra una explicación al pasar el cursor o hacer clic. */
function InfoAyuda({ titulo, descripcion }: { titulo: string; descripcion: string }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        closeDelay={100}
        aria-label={`Información sobre ${titulo}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-slate-200/70 aria-expanded:text-slate-700 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 dark:aria-expanded:bg-white/10 dark:aria-expanded:text-slate-200"
      >
        <Info size={14} />
      </PopoverTrigger>
      <PopoverContent side="top" align="center">
        <p className="font-medium text-slate-900 dark:text-slate-100">{titulo}</p>
        <p className="mt-1 text-slate-600 dark:text-slate-300">{descripcion}</p>
      </PopoverContent>
    </Popover>
  );
}

export function CampoTexto({
  id,
  etiqueta,
  valor,
  onCambio,
  errores,
  placeholder,
  ayuda,
  inputMode,
  maxLength,
  marca,
}: {
  id: string;
  etiqueta: string;
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  ayuda?: string;
  inputMode?: "numeric";
  maxLength?: number;
  marca?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-6 items-center gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {etiqueta}
        </label>
        {ayuda && <InfoAyuda titulo={etiqueta} descripcion={ayuda} />}
      </div>
      <Input
        id={id}
        value={valor ?? ""}
        placeholder={placeholder}
        inputMode={inputMode}
        pattern={inputMode === "numeric" ? "[0-9]*" : undefined}
        maxLength={maxLength}
        aria-invalid={errores ? true : undefined}
        onChange={(e) => {
          const limpio = inputMode === "numeric" ? e.target.value.replace(/\D/g, "") : e.target.value;
          onCambio(maxLength ? limpio.slice(0, maxLength) : limpio);
        }}
      />
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </div>
  );
}

/** Lista desplegable con búsqueda que solo admite valores de `opciones`. */
export function CampoSeleccion({
  id,
  etiqueta,
  opciones,
  valor,
  onCambio,
  errores,
  placeholder,
  deshabilitado,
  marca,
}: {
  id: string;
  etiqueta: string;
  opciones: readonly string[];
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  deshabilitado?: boolean;
  marca?: string;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      <GlideSelect
        id={id}
        fullWidth
        searchable
        options={opciones}
        value={valor ?? ""}
        onChange={onCambio}
        placeholder={placeholder}
        ariaInvalid={Boolean(errores)}
        disabled={deshabilitado}
      />
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </div>
  );
}
