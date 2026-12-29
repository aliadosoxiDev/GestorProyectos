import { createContext, use, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { Check, Link2, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ErrorAgente } from "@/components/hugo/agente-hugo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Dato, Respaldo } from "@/db/schema/modelos-mga";
import { leerCifra } from "@/lib/leer-cifra";
import { cn } from "@/lib/utils";
import { buscarProductosDnp, buscarRespaldoCifra, editarModeloMga, fijarCifraModeloMga, indicadoresProductoDnp, respaldarCifraModeloMga } from "../actions";
import { medidaEnTexto } from "../domain/alcance-modelo";
import { citaVigente, type DocumentoMga } from "../domain/evidencia";
import type { RutaDato, ValorMagnitud } from "../domain/operaciones";
import type { OperacionEstructural } from "../schemas";
import type { CandidatoRespaldo } from "../server/editar-modelo-mga";

type Resultado = { error: string } | null;

type Edicion = {
  soportes: DocumentoMga[];
  proyectoId: string;
  editable: boolean;
  /** Corre una acción del modelo y muestra su error arriba del panel. Devuelve si salió bien. */
  correr: (accion: () => Promise<Resultado>) => Promise<boolean>;
};

export const ContextoEdicion = createContext<Edicion>({ soportes: [], proyectoId: "", editable: false, correr: async () => false });

/**
 * Lo que comparten las piezas editables del panel: el proyecto, si se puede
 * editar y dónde se muestra el error de la última acción.
 */
export function EdicionModelo({ proyectoId, editable, children, soportes }: { soportes: DocumentoMga[]; proyectoId: string; editable: boolean; children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const correr = async (accion: () => Promise<Resultado>) => {
    setError(null);
    try {
      const resultado = await accion();
      if (resultado?.error) {
        setError(resultado.error);
        return false;
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cambio. Intenta de nuevo.");
      return false;
    }
  };
  return (
    <ContextoEdicion value={{ proyectoId, editable, correr, soportes }}>
      {error && (
        // Fijo en la pantalla: el panel es largo y el cambio que falló puede estar lejos del inicio.
        <div
          role="alert"
          className="fixed right-6 bottom-6 z-40 flex max-w-md items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-[#121824]"
        >
          <ErrorAgente>{error}</ErrorAgente>
          <button type="button" onClick={() => setError(null)} aria-label="Cerrar el aviso" className="cursor-pointer text-slate-400 hover:text-slate-600">
            <X size={14} />
          </button>
        </div>
      )}
      {children}
    </ContextoEdicion>
  );
}

/** Corre operaciones de estructura sobre el modelo. */
function useOperar() {
  const { proyectoId, editable, correr } = use(ContextoEdicion);
  const [pendiente, iniciar] = useTransition();
  const operar = (operaciones: OperacionEstructural[], alTerminar?: (ok: boolean) => void) =>
    iniciar(async () => {
      const ok = await correr(() => editarModeloMga({ proyectoId, operaciones }));
      alTerminar?.(ok);
    });
  return { editable, pendiente, operar };
}

const CAMPO =
  "w-full rounded-md border border-blue-400 bg-white px-2 py-1 text-sm text-slate-800 outline-none ring-2 ring-blue-100 dark:bg-[#121824] dark:text-slate-100 dark:ring-blue-500/25";
const ICONO = "inline-flex cursor-pointer items-center rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200";
const ENLACE = "inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-60 dark:text-blue-300";

/** Un campo de texto que se abre en su sitio: Enter guarda, Escape cancela. */
function CampoTexto({
  inicial,
  multilinea,
  etiqueta,
  alGuardar,
  alCancelar,
}: {
  inicial: string;
  multilinea?: boolean;
  etiqueta: string;
  alGuardar: (texto: string) => void;
  alCancelar: () => void;
}) {
  const [texto, setTexto] = useState(inicial);
  const teclas = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (!multilinea || !e.shiftKey)) {
      e.preventDefault();
      alGuardar(texto);
    }
    if (e.key === "Escape") alCancelar();
  };
  return (
    <span className={cn("flex w-full items-start gap-1", multilinea && "flex-wrap justify-end")}>
      {multilinea ? (
        // Crece con el texto y deja los botones debajo: un nodo de árbol es largo y su columna, angosta.
        <textarea autoFocus aria-label={etiqueta} value={texto} rows={2} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclas} className={cn(CAMPO, "field-sizing-content min-h-16")} />
      ) : (
        <input autoFocus aria-label={etiqueta} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclas} className={CAMPO} />
      )}
      <button type="button" onClick={() => alGuardar(texto)} aria-label="Guardar" className={ICONO}>
        <Check size={14} />
      </button>
      <button type="button" onClick={alCancelar} aria-label="Cancelar" className={ICONO}>
        <X size={14} />
      </button>
    </span>
  );
}

/** Un texto del modelo que la persona cambia en su sitio con un clic en el lápiz. */
export function TextoEditable({
  texto,
  vacio,
  etiqueta,
  operacion,
  multilinea,
  prefijo,
  className,
}: {
  texto: string;
  vacio: string;
  etiqueta: string;
  /** Null: lo escrito no sirve y no se guarda nada. */
  operacion: (texto: string) => OperacionEstructural | null;
  multilinea?: boolean;
  /** Lo que va antes del texto al mostrarlo ("Unidad"), y no al editarlo. */
  prefijo?: string;
  className?: string;
}) {
  const { editable, pendiente, operar } = useOperar();
  const [editando, setEditando] = useState(false);
  if (editando) {
    return (
      <CampoTexto
        inicial={texto}
        multilinea={multilinea}
        etiqueta={etiqueta}
        alCancelar={() => setEditando(false)}
        alGuardar={(nuevo) => {
          setEditando(false);
          const op = nuevo.trim() !== texto ? operacion(nuevo) : null;
          if (op) operar([op]);
        }}
      />
    );
  }
  return (
    <span className={cn("group/texto", className)}>
      {texto ? `${prefijo ? `${prefijo} ` : ""}${texto}` : <span className="text-slate-400 italic dark:text-slate-500">{vacio}</span>}
      {editable && (
        <button type="button" onClick={() => setEditando(true)} aria-label={`Editar ${etiqueta}`} className={cn(ICONO, "ml-1 align-middle opacity-0 group-hover/texto:opacity-100 focus:opacity-100")}>
          {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Pencil size={12} />}
        </button>
      )}
    </span>
  );
}

/** Quita un elemento del modelo, después de confirmarlo. */
export function BotonQuitar({ id, que, aviso }: { id: string; que: string; aviso?: string }) {
  const { editable, pendiente, operar } = useOperar();
  if (!editable) return null;
  const quitar = () => {
    if (!window.confirm(`¿Quitar ${que}?${aviso ? ` ${aviso}` : ""}`)) return;
    operar([{ op: "quitar", id }]);
  };
  return (
    <button type="button" onClick={quitar} disabled={pendiente} aria-label={`Quitar ${que}`} className={cn(ICONO, "hover:text-rose-600")}>
      {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
    </button>
  );
}

/** "Agregar ...": abre un campo de texto y agrega el elemento con lo escrito. */
export function AgregarTexto({
  etiqueta,
  operacion,
  alPasar,
  multilinea,
}: {
  etiqueta: string;
  /** Null: lo escrito no sirve y no se guarda nada. */
  operacion: (texto: string) => OperacionEstructural | null;
  /** Solo se ve al pasar el cursor por el elemento que lo contiene (con la clase `group/fila`) o con el foco. */
  alPasar?: boolean;
  multilinea?: boolean;
}) {
  const { editable, pendiente, operar } = useOperar();
  const [abierto, setAbierto] = useState(false);
  if (!editable) return null;
  if (abierto) {
    return (
      <CampoTexto
        inicial=""
        multilinea={multilinea}
        etiqueta={etiqueta}
        alCancelar={() => setAbierto(false)}
        alGuardar={(texto) => {
          const op = texto.trim() ? operacion(texto) : null;
          if (op) operar([op], (ok) => ok && setAbierto(false));
        }}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setAbierto(true)}
      disabled={pendiente}
      className={cn(ENLACE, alPasar && "opacity-0 group-hover/fila:opacity-100 focus:opacity-100")}
    >
      {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
      {etiqueta}
    </button>
  );
}

/** Elegir con qué elementos se relaciona uno: el objetivo de un producto, las causas de un objetivo, los sitios de un producto. */
export function EditorVinculos({
  etiqueta,
  resumen,
  opciones,
  seleccion,
  multiple,
  operacion,
}: {
  etiqueta: string;
  /** Lo que se ve sin abrir: el vínculo actual. */
  resumen: ReactNode;
  opciones: { id: string; texto: string }[];
  seleccion: string[];
  multiple: boolean;
  operacion: (ids: string[]) => OperacionEstructural;
}) {
  const { editable, pendiente, operar } = useOperar();
  const [abierto, setAbierto] = useState(false);
  const [marcados, setMarcados] = useState<string[]>(seleccion);
  if (!editable) return <>{resumen}</>;

  const alternar = (id: string) => {
    if (!multiple) {
      setAbierto(false);
      operar([operacion(seleccion.includes(id) ? [] : [id])]);
      return;
    }
    setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  };
  const guardar = () => {
    setAbierto(false);
    if ([...marcados].sort().join() !== [...seleccion].sort().join()) operar([operacion(marcados)]);
  };

  return (
    <Popover
      open={abierto}
      onOpenChange={(abrir) => {
        if (abrir) setMarcados(seleccion);
        setAbierto(abrir);
      }}
    >
      <PopoverTrigger className="group/vinculo inline-flex cursor-pointer items-center gap-1 text-left hover:text-blue-700 dark:hover:text-blue-300" aria-label={etiqueta}>
        {resumen}
        {pendiente ? <Loader2 size={11} className="shrink-0 animate-spin" /> : <Link2 size={11} className="shrink-0 opacity-50 group-hover/vinculo:opacity-100" />}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-80 space-y-2 p-3">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{etiqueta}</p>
        {opciones.length === 0 ? (
          <p className="text-xs text-slate-500">No hay de dónde elegir todavía.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {opciones.map((o) => (
              <li key={o.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5">
                  <input
                    type={multiple ? "checkbox" : "radio"}
                    checked={multiple ? marcados.includes(o.id) : seleccion.includes(o.id)}
                    onChange={() => alternar(o.id)}
                    className="mt-0.5"
                  />
                  {o.texto}
                </label>
              </li>
            ))}
          </ul>
        )}
        {!multiple && seleccion.length > 0 && (
          <button type="button" onClick={() => alternar(seleccion[0])} className={ENLACE}>
            Dejar sin vincular
          </button>
        )}
        {multiple && (
          <div className="flex justify-end">
            <button type="button" onClick={guardar} className="cursor-pointer rounded-full bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800">
              Guardar
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * El código DNP de un producto o un indicador. El de un producto se busca en
 * el catálogo por código o nombre. El de un indicador se elige entre los del
 * producto en el catálogo.
 */
export function CodigoDnp({
  codigo,
  codigoProducto,
  operacion,
}: {
  codigo: string | null;
  /** Para un indicador: el código del producto, de donde salen sus indicadores. Undefined para un producto. */
  codigoProducto?: string | null;
  operacion: (codigo: string | null, nombre: string | null) => OperacionEstructural;
}) {
  const { editable, pendiente, operar } = useOperar();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [opciones, setOpciones] = useState<{ codigo: string; nombre: string; detalle?: string }[] | null>(null);
  const [buscando, iniciar] = useTransition();
  const esIndicador = codigoProducto !== undefined;
  const resumen = <span>{codigo ? `Código DNP ${codigo}` : "Sin código DNP"}</span>;
  if (!editable) return resumen;

  const buscar = (consulta: string) =>
    iniciar(async () => {
      if (esIndicador) {
        const indicadores = codigoProducto ? await indicadoresProductoDnp({ codigo: codigoProducto }) : [];
        setOpciones(indicadores.map((i) => ({ codigo: i.codigo, nombre: i.nombre, detalle: i.principal ? "Principal" : undefined })));
        return;
      }
      const productos = await buscarProductosDnp({ texto: consulta });
      setOpciones(productos.map((p) => ({ codigo: p.codigo, nombre: p.nombre, detalle: p.medidoA })));
    });

  const elegir = (codigoNuevo: string | null, nombre: string | null) => {
    setAbierto(false);
    operar([operacion(codigoNuevo, nombre)]);
  };

  return (
    <Popover
      open={abierto}
      onOpenChange={(abrir) => {
        setAbierto(abrir);
        if (abrir && esIndicador) buscar("");
      }}
    >
      <PopoverTrigger className="inline-flex cursor-pointer items-center gap-1 hover:text-blue-700 dark:hover:text-blue-300" aria-label="Cambiar el código DNP">
        {resumen}
        {pendiente ? <Loader2 size={11} className="animate-spin" /> : <Pencil size={11} className="opacity-50" />}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-96 space-y-2 p-3">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{esIndicador ? "Indicadores del producto en el catálogo del DNP" : "Buscar en el catálogo del DNP"}</p>
        {esIndicador && !codigoProducto && <p className="text-xs text-slate-500">Primero ponle código DNP al producto.</p>}
        {!esIndicador && (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              buscar(texto);
            }}
          >
            <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Código o nombre, p. ej. sedes dotadas" className={CAMPO} />
            <button type="submit" aria-label="Buscar" className={ICONO}>
              {buscando ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            </button>
          </form>
        )}
        {opciones && opciones.length === 0 && <p className="text-xs text-slate-500">Sin resultados.</p>}
        {opciones && opciones.length > 0 && (
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {opciones.map((o) => (
              <li key={o.codigo}>
                <button
                  type="button"
                  onClick={() => elegir(o.codigo, o.nombre)}
                  className="w-full cursor-pointer rounded px-1.5 py-1 text-left text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <span className="font-medium tabular-nums">{o.codigo}</span> {o.nombre}
                  {o.detalle && <span className="block text-slate-500">{o.detalle}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {codigo && (
          <button type="button" onClick={() => elegir(null, null)} className={ENLACE}>
            Quitar el código
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Agrega un sitio de intervención: nombre, municipio del proyecto y código oficial. */
export function AgregarSitio({ municipios }: { municipios: string[] }) {
  const { editable, pendiente, operar } = useOperar();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [municipio, setMunicipio] = useState(municipios[0] ?? "");
  const [codigo, setCodigo] = useState("");
  if (!editable) return null;
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={ENLACE}>
        <Plus size={12} />
        Agregar sitio
      </button>
    );
  }
  const guardar = () => {
    if (!nombre.trim() || !municipio.trim()) return;
    operar([{ op: "agregarSitio", nombre, municipio, codigoOficial: codigo.trim() || null }], (ok) => {
      if (!ok) return;
      setAbierto(false);
      setNombre("");
      setCodigo("");
    });
  };
  return (
    <form
      className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-3 dark:border-white/10"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre de la sede o sitio" aria-label="Nombre del sitio" className={CAMPO} />
      {municipios.length > 0 ? (
        <select value={municipio} onChange={(e) => setMunicipio(e.target.value)} aria-label="Municipio" className={CAMPO}>
          {municipios.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      ) : (
        <input value={municipio} onChange={(e) => setMunicipio(e.target.value)} placeholder="Municipio" aria-label="Municipio" className={CAMPO} />
      )}
      <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código DANE (opcional)" aria-label="Código oficial" className={CAMPO} />
      <div className="flex justify-end gap-2 sm:col-span-3">
        <button type="button" onClick={() => setAbierto(false)} className="cursor-pointer text-xs text-slate-500 hover:text-slate-700">
          Cancelar
        </button>
        <button type="submit" disabled={pendiente} className="cursor-pointer rounded-full bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {pendiente ? "Guardando..." : "Agregar"}
        </button>
      </div>
    </form>
  );
}

/** Un selector simple de una lista fija, que guarda al cambiar: el componente del presupuesto o la etapa de una actividad. */
export function SelectorSimple({
  etiqueta,
  valor,
  opciones,
  operacion,
}: {
  etiqueta: string;
  valor: string;
  opciones: { valor: string; texto: string }[];
  operacion: (valor: string) => OperacionEstructural;
}) {
  const { editable, pendiente, operar } = useOperar();
  const actual = opciones.find((o) => o.valor === valor)?.texto ?? valor;
  if (!editable) return <span>{actual}</span>;
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      disabled={pendiente}
      onChange={(e) => operar([operacion(e.target.value)])}
      className="min-w-0 max-w-full cursor-pointer rounded border-none bg-transparent p-0 text-xs text-inherit hover:text-blue-700 focus:ring-1 dark:hover:text-blue-300"
    >
      {opciones.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.texto}
        </option>
      ))}
    </select>
  );
}

/** Cómo se escribe y se muestra una cifra del modelo. */
type FormatoCifra = { tipo: "numero"; sufijo?: string } | { tipo: "magnitud" };

function textoCifra(valor: number | ValorMagnitud, formato: FormatoCifra) {
  if (typeof valor === "object") return `${valor.cantidad.toLocaleString("es-CO")} ${valor.unidad} en ${valor.anio}`;
  return `${valor.toLocaleString("es-CO")}${formato.tipo === "numero" && formato.sufijo ? ` ${formato.sufijo}` : ""}`;
}

/**
 * Una cifra del modelo con su respaldo. Quien puede editar la cambia con un
 * clic (queda confirmada por esa persona), la confirma tal como está o le
 * busca respaldo en el expediente: hasta tres fragmentos que traen el número,
 * y un clic en uno la deja con fuente. Nada de eso llama al modelo.
 */
export function CifraModelo<T extends number | ValorMagnitud>({
  etiqueta,
  ruta,
  dato,
  formato,
}: {
  etiqueta: string;
  ruta: RutaDato;
  dato: Dato<T>;
  formato: FormatoCifra;
}) {
  const { proyectoId, editable, correr } = use(ContextoEdicion);
  const [editando, setEditando] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const [errorCampo, setErrorCampo] = useState<string | null>(null);
  const { soportes } = use(ContextoEdicion);
  const vencida = dato.respaldo.tipo !== "sin_respaldo" && dato.respaldo.cita && !citaVigente(dato.respaldo.cita, soportes);
  const { color, texto } = vencida ? { color: "bg-amber-500", texto: "Respaldo por revisar" } : respaldoTexto(dato.respaldo);

  const fijar = (valor: number | ValorMagnitud | null) =>
    iniciar(async () => {
      if (await correr(() => fijarCifraModeloMga({ proyectoId, ruta, valor }))) setEditando(false);
    });

  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{etiqueta}</span>
        {editando ? (
          <EditorCifra
            dato={dato}
            formato={formato}
            error={errorCampo}
            alCancelar={() => setEditando(false)}
            alGuardar={(valor) => {
              if (valor === undefined) {
                setErrorCampo(formato.tipo === "magnitud" ? "Escribe la cantidad, la unidad y el año" : "Escribe un número");
                return;
              }
              setErrorCampo(null);
              fijar(valor);
            }}
          />
        ) : editable ? (
          <button
            type="button"
            onClick={() => setEditando(true)}
            disabled={pendiente}
            aria-label={`Editar ${etiqueta}`}
            className="cursor-text rounded-md px-1 py-0.5 text-slate-800 tabular-nums transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {pendiente ? <Loader2 size={13} className="animate-spin" /> : dato.valor === null ? <span className="text-slate-400 italic">Falta</span> : textoCifra(dato.valor, formato)}
          </button>
        ) : dato.valor === null ? (
          <span className="text-sm text-slate-400 italic dark:text-slate-500">Falta</span>
        ) : (
          <span className="text-slate-800 dark:text-slate-200">{textoCifra(dato.valor, formato)}</span>
        )}
        <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={texto}>
          <span className={`size-1.5 rounded-full ${color}`} aria-hidden />
          {texto}
        </span>
        {editable && !editando && dato.valor !== null && dato.respaldo.tipo === "sin_respaldo" && (
          <>
            <button type="button" onClick={() => fijar(dato.valor)} disabled={pendiente} className={ENLACE}>
              Confirmar
            </button>
            <BuscarRespaldo ruta={ruta} />
          </>
        )}
        {editable && !editando && dato.valor !== null && (vencida || (dato.respaldo.tipo === "confirmado" && !dato.respaldo.cita)) && <BuscarRespaldo ruta={ruta} />}
      </p>
    </div>
  );
}

function EditorCifra<T extends number | ValorMagnitud>({
  dato,
  formato,
  error,
  alGuardar,
  alCancelar,
}: {
  dato: Dato<T>;
  formato: FormatoCifra;
  error: string | null;
  /** undefined: lo escrito no sirve. null: vaciar la cifra. */
  alGuardar: (valor: number | ValorMagnitud | null | undefined) => void;
  alCancelar: () => void;
}) {
  const magnitud = typeof dato.valor === "object" && dato.valor !== null ? dato.valor : null;
  const numero = typeof dato.valor === "number" ? dato.valor : null;
  const [cantidad, setCantidad] = useState(magnitud ? String(magnitud.cantidad) : numero !== null ? String(numero) : "");
  const [unidad, setUnidad] = useState(magnitud?.unidad ?? "");
  const [anio, setAnio] = useState(magnitud ? String(magnitud.anio) : String(new Date().getFullYear()));

  const leer = (): number | ValorMagnitud | null | undefined => {
    const n = leerCifra(cantidad);
    if (formato.tipo === "numero") return n;
    if (n === null && !unidad.trim()) return null;
    const a = Number(anio);
    if (n === null || n === undefined || !unidad.trim() || !Number.isInteger(a)) return undefined;
    return { cantidad: n, unidad: unidad.trim(), anio: a };
  };
  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") alGuardar(leer());
    if (e.key === "Escape") alCancelar();
  };
  const corto = "rounded-md border border-blue-400 bg-white px-2 py-0.5 text-sm tabular-nums outline-none ring-2 ring-blue-100 dark:bg-[#121824] dark:ring-blue-500/25";
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <input autoFocus inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} onKeyDown={teclas} aria-label="Cantidad" className={`${corto} w-28 text-right`} />
      {formato.tipo === "magnitud" && (
        <>
          <input value={unidad} onChange={(e) => setUnidad(e.target.value)} onKeyDown={teclas} placeholder="unidad" aria-label="Unidad" className={`${corto} w-32`} />
          <span className="text-xs text-slate-500">en</span>
          <input inputMode="numeric" value={anio} onChange={(e) => setAnio(e.target.value)} onKeyDown={teclas} aria-label="Año" className={`${corto} w-16`} />
        </>
      )}
      <button type="button" onClick={() => alGuardar(leer())} aria-label="Guardar" className={ICONO}>
        <Check size={14} />
      </button>
      <button type="button" onClick={alCancelar} aria-label="Cancelar" className={ICONO}>
        <X size={14} />
      </button>
      {error && <span className="w-full text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Hasta tres fragmentos del expediente con la cifra: un clic en uno la deja con fuente. */
function BuscarRespaldo({ ruta }: { ruta: RutaDato }) {
  const { proyectoId, correr } = use(ContextoEdicion);
  const [abierto, setAbierto] = useState(false);
  const [candidatos, setCandidatos] = useState<CandidatoRespaldo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const buscar = () =>
    iniciar(async () => {
      setError(null);
      setCandidatos(null);
      const resultado = await buscarRespaldoCifra({ proyectoId, ruta });
      if ("error" in resultado) setError(resultado.error);
      else setCandidatos(resultado.candidatos);
    });
  const elegir = (c: CandidatoRespaldo) =>
    iniciar(async () => {
      if (await correr(() => respaldarCifraModeloMga({ proyectoId, ruta, versionId: c.versionId, orden: c.orden }))) setAbierto(false);
    });

  return (
    <Popover
      open={abierto}
      onOpenChange={(abrir) => {
        setAbierto(abrir);
        if (abrir) buscar();
      }}
    >
      <PopoverTrigger className={ENLACE}>
        <Search size={11} />
        Buscar respaldo
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-[28rem] space-y-2 p-3">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Fragmentos del expediente que traen la cifra</p>
        {pendiente && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 size={12} className="animate-spin" />
            Buscando...
          </p>
        )}
        {error && <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
        {candidatos && candidatos.length === 0 && (
          <p className="text-xs text-slate-500">Ningún documento del expediente trae esa cifra. Súbelo o pídele a Hugo que la busque.</p>
        )}
        {candidatos && candidatos.length > 0 && (
          <ul className="space-y-1.5">
            {candidatos.map((c) => (
              <li key={`${c.versionId}-${c.orden}`}>
                <button
                  type="button"
                  onClick={() => elegir(c)}
                  disabled={pendiente}
                  className="w-full cursor-pointer rounded-lg border border-slate-200 p-2 text-left text-xs hover:border-blue-400 hover:bg-blue-50/50 disabled:opacity-60 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <span className="block font-medium text-slate-800 dark:text-slate-100">
                    {c.documento}
                    {c.pagina ? `, página ${c.pagina}` : ""}
                  </span>
                  <span className="block text-slate-600 dark:text-slate-300">{c.extracto}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** El respaldo de una cifra: el color del punto y lo que se sabe de su origen. */
export function respaldoTexto(respaldo: Respaldo): { color: string; texto: string } {
  const cita = (c: { documento: string; pagina: number | null }) => (c.pagina ? `${c.documento}, página ${c.pagina}` : c.documento);
  switch (respaldo.tipo) {
    case "con_fuente":
      return { color: "bg-emerald-500", texto: `Con fuente: ${cita(respaldo.cita)}` };
    case "confirmado":
      return { color: "bg-sky-500", texto: respaldo.cita ? `Confirmado con ${cita(respaldo.cita)}` : respaldo.alcance ? `Del alcance confirmado: ${medidaEnTexto(respaldo.alcance)}` : "Confirmado por el equipo" };
    case "sin_respaldo":
      return { color: "bg-amber-500", texto: respaldo.nota ? `Sin respaldo. Nota: ${respaldo.nota}` : "Sin respaldo" };
  }
}
