"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  FileCheck2,
  Landmark,
  Plus,
  ReceiptText,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";
import type { FichaMaestra } from "@/db/schema";
import { cn } from "@/lib/utils";
import { confirmarCertificados } from "../actions";
import { claveEncabezado } from "@/lib/libros";
import { camposFaltantes } from "../domain/ficha-maestra";
import { grupos } from "../domain/seleccion";

type TipoGrupo = keyof typeof grupos;

type ItemGrupo = {
  clave: string;
  ambito: string;
  motivo: string | null;
  propuesto: boolean;
  seleccionado: boolean;
};

const FIJOS = [
  "Certificado de afectación",
  "Certificado de planeación",
  "Certificado de precios",
  "Certificado único",
] as const;

const META_GRUPO: Record<
  TipoGrupo,
  {
    titulo: string;
    ayuda: string;
    placeholder: string;
    botonAgregar: string;
    icono: typeof Building2;
  }
> = {
  sectorial: {
    titulo: "Secretarías del sector",
    ayuda: "Marca las secretarías que deben certificar existencia, funcionamiento y no duplicidad.",
    placeholder: "Nombre de la secretaría, por ejemplo Secretaría de Salud Departamental",
    botonAgregar: "Agregar secretaría",
    icono: Building2,
  },
  etnico: {
    titulo: "Planes de vida o etnodesarrollo",
    ayuda: "Marca los municipios con sedes en territorio étnico o agrega otros desde la lista del proyecto.",
    placeholder: "Selecciona un municipio",
    botonAgregar: "Agregar municipio",
    icono: Users,
  },
  cotizacion: {
    titulo: "Solicitudes de cotización",
    ayuda: "Marca los grupos de bienes o servicios que requieren estudio de mercado.",
    placeholder: "Nombre del grupo, por ejemplo Interventoría del proyecto",
    botonAgregar: "Agregar grupo",
    icono: ReceiptText,
  },
};

const INPUT_CLASE =
  "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-2xs outline-none transition-colors placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:border-blue-400 dark:focus:ring-blue-400/20";

export function ConfirmarPropuesta({
  proyectoId,
  ficha,
  municipiosProyecto,
  desactualizado,
  anexo,
  conAnteriores,
}: {
  proyectoId: string;
  ficha: FichaMaestra;
  municipiosProyecto: readonly string[];
  desactualizado: boolean;
  /** El anexo y su sustento: es lo primero que se revisa. */
  anexo: ReactNode;
  /** Si ya hay documentos de antes, que esta confirmación reemplaza. */
  conAnteriores: boolean;
}) {
  const [error, setError] = useState("");
  const [pendiente, iniciar] = useTransition();
  const propuestas = ficha.seleccion?.propuestas ?? [];
  const valor = (c: string) => ficha.datos.find((d) => d.campo === c)?.valor ?? "";
  const alcaldes = propuestas.filter((p) => p.tipo === "alcalde");
  const municipiosDisponibles =
    ficha.control?.municipios.length ? ficha.control.municipios : municipiosProyecto;
  const version = ficha.versionAnexo;

  const [nombre, setNombre] = useState(() => valor("Nombre del proyecto"));
  const [mga, setMga] = useState(() => valor("ID MGA"));
  const [exclusiones, setExclusiones] = useState("");
  const [notaOpcionalAbierta, setNotaOpcionalAbierta] = useState(false);

  const [itemsPorGrupo, setItemsPorGrupo] = useState<Record<TipoGrupo, ItemGrupo[]>>(() => ({
    sectorial: propuestas
      .filter((p) => p.tipo === "sectorial")
      .map((p) => ({
        clave: claveEncabezado(p.ambito),
        ambito: p.ambito,
        motivo: p.motivo,
        propuesto: true,
        seleccionado: true,
      })),
    etnico: propuestas
      .filter((p) => p.tipo === "etnico")
      .map((p) => ({
        clave: claveEncabezado(p.ambito),
        ambito: p.ambito,
        motivo: p.motivo,
        propuesto: true,
        seleccionado: true,
      })),
    cotizacion: propuestas
      .filter((p) => p.tipo === "cotizacion")
      .map((p) => ({
        clave: claveEncabezado(p.ambito),
        ambito: p.ambito,
        motivo: p.motivo,
        propuesto: true,
        seleccionado: true,
      })),
  }));

  if (desactualizado || !version || ficha.control?.errores.length) {
    return (
      <div className="space-y-5">
        {anexo}
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 space-y-1">
              <p className="font-medium">Corrige las fuentes o las indicaciones y prepara una nueva propuesta.</p>
              {ficha.control?.errores.map((e) => (
                <p key={e} className="break-words text-xs opacity-90">
                  {e}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // El nombre y el ID se escriben aquí mismo: los demás solo salen de la ficha.
  const faltan = camposFaltantes(ficha.datos).filter((c) => c !== "Nombre del proyecto" && c !== "ID MGA");

  const alternarItem = (tipo: TipoGrupo, clave: string) => {
    setItemsPorGrupo((prev) => ({
      ...prev,
      [tipo]: prev[tipo].map((item) =>
        item.clave === clave ? { ...item, seleccionado: !item.seleccionado } : item,
      ),
    }));
  };

  const agregarItem = (tipo: TipoGrupo, texto: string) => {
    const limpio = texto.trim().replace(/\s+/g, " ");
    if (limpio.length < 2) return;
    const clave = claveEncabezado(limpio);
    setItemsPorGrupo((prev) => {
      const lista = prev[tipo];
      const existente = lista.find((i) => i.clave === clave);
      if (existente) {
        return {
          ...prev,
          [tipo]: lista.map((i) => (i.clave === clave ? { ...i, seleccionado: true } : i)),
        };
      }
      return {
        ...prev,
        [tipo]: [
          ...lista,
          {
            clave,
            ambito: limpio,
            motivo: null,
            propuesto: false,
            seleccionado: true,
          },
        ],
      };
    });
  };

  const quitarAgregado = (tipo: TipoGrupo, clave: string) => {
    setItemsPorGrupo((prev) => ({
      ...prev,
      [tipo]: prev[tipo].filter((i) => i.clave !== clave),
    }));
  };

  const seleccionadosDe = (tipo: TipoGrupo) =>
    itemsPorGrupo[tipo].filter((i) => i.seleccionado).map((i) => i.ambito);

  const excluidosPropuestos = (Object.keys(grupos) as TipoGrupo[]).flatMap((tipo) =>
    itemsPorGrupo[tipo].filter((i) => i.propuesto && !i.seleccionado).map((i) => i.ambito),
  );
  const requiereJustificacion = excluidosPropuestos.length > 0;

  const totalSeleccionados =
    FIJOS.length +
    alcaldes.length +
    seleccionadosDe("sectorial").length +
    seleccionadosDe("etnico").length +
    seleccionadosDe("cotizacion").length;

  return (
    <form
      className="min-w-0 rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/10 dark:bg-white/[0.02]"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        const boton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const redacta = boton?.value === "claude" ? "claude" : "hugo";
        iniciar(async () => {
          try {
            await confirmarCertificados({
              proyectoId,
              version,
              nombre: nombre.trim(),
              mga: mga.trim(),
              sectorial: seleccionadosDe("sectorial"),
              etnico: seleccionadosDe("etnico"),
              cotizacion: seleccionadosDe("cotizacion"),
              exclusiones: exclusiones.trim(),
              redacta,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo confirmar la propuesta.");
          }
        });
      }}
    >
      <Paso numero={1} titulo="Revisa las sedes del anexo" ayuda="De aquí salen las sedes y las cifras de todos los documentos. Descárgalo y comprueba que estén las que van.">
          {anexo}
        {faltan.length > 0 && (
          <div role="status" className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 text-xs leading-relaxed">
              <p className="font-semibold">Hugo no pudo sustentar estos datos comunes: {faltan.join(", ")}.</p>
              <p className="mt-0.5 opacity-90">
                Si confirmas así, cada documento los busca por su cuenta y pueden no coincidir. Puedes escribirlos en las indicaciones y preparar otra propuesta.
              </p>
            </div>
          </div>
        )}

      </Paso>

      <Paso numero={2} titulo="Ajusta los documentos" ayuda="Los documentos base y los alcaldes van siempre. Marca o desmarca los demás.">
        <section className="grid gap-3 @2xl:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-white/8 dark:bg-white/[0.025]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <ShieldCheck size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Documentos base incluidos</span>
              <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
                {FIJOS.length}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {FIJOS.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                >
                  <Check size={11} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          {alcaldes.length > 0 && (
            <div className="min-w-0 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-white/8 dark:bg-white/[0.025]">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Landmark size={14} className="shrink-0 text-blue-600 dark:text-blue-400" />
                <span>Certificados de alcaldes</span>
                <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {alcaldes.length}
                </span>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {alcaldes.map((a) => (
                  <span
                    key={a.ambito}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                  >
                    <Check size={11} className="shrink-0 text-blue-600 dark:text-blue-400" />
                    {a.ambito}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Grupos seleccionables con checkbox y selector */}
        <section className="space-y-4">
          {(Object.keys(grupos) as TipoGrupo[]).map((tipo) => (
            <SelectorGrupo
              key={tipo}
              tipo={tipo}
              items={itemsPorGrupo[tipo]}
              municipiosDisponibles={tipo === "etnico" ? municipiosDisponibles : null}
              onAlternar={(clave) => alternarItem(tipo, clave)}
              onAgregar={(texto) => agregarItem(tipo, texto)}
              onQuitar={(clave) => quitarAgregado(tipo, clave)}
            />
          ))}
        </section>

        {/* Justificación de exclusiones (solo si se quitó algo que Hugo propuso) */}
        {requiereJustificacion ? (
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 dark:border-amber-400/20 dark:bg-amber-500/[0.06]">
            <label className="block">
              <div className="flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Cuenta por qué no van estos documentos
                  </span>
                  <p className="mt-0.5 break-words text-xs text-amber-800/90 dark:text-amber-200/80">
                    {`Quitaste: ${excluidosPropuestos.join(", ")}.`}
                  </p>
                </div>
              </div>
              <textarea
                className={cn(
                  INPUT_CLASE,
                  "mt-2.5 border-amber-300/80 bg-white focus:border-amber-500 focus:ring-amber-500/15 dark:border-amber-400/25",
                )}
                name="exclusiones"
                required
                rows={2}
                maxLength={2000}
                placeholder="Indica brevemente el motivo para dejar constancia en el paquete."
                value={exclusiones}
                onChange={(e) => setExclusiones(e.target.value)}
              />
            </label>
          </div>
        ) : (
          <div>
            {!notaOpcionalAbierta ? (
              <button
                type="button"
                onClick={() => setNotaOpcionalAbierta(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <Plus size={13} />
                Agregar nota de exclusiones o aclaración del equipo (opcional)
              </button>
            ) : (
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nota o aclaración del equipo (opcional)
                </span>
                <textarea
                  className={INPUT_CLASE}
                  name="exclusiones"
                  rows={2}
                  maxLength={2000}
                  placeholder="Si aplica, deja una nota sobre documentos excluidos o decisiones del equipo."
                  value={exclusiones}
                  onChange={(e) => setExclusiones(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
      </Paso>

      <Paso numero={3} titulo="Verifica la identificación en la MGA" ayuda="Este nombre y este ID van iguales en todos los documentos.">
        <div className="grid gap-3.5 @xl:grid-cols-[1fr_11rem]">
          <label className="block min-w-0">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Nombre oficial del proyecto en la MGA
            </span>
            <textarea
              className={INPUT_CLASE}
              name="nombre"
              required
              minLength={3}
              maxLength={2000}
              rows={2}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">ID MGA</span>
            <input
              className={cn(INPUT_CLASE, "font-mono tabular-nums")}
              name="mga"
              inputMode="numeric"
              pattern="[0-9]{1,20}"
              placeholder="Ej. 1897046"
              value={mga}
              onChange={(e) => setMga(e.target.value)}
            />
          </label>
        </div>
        {conAnteriores && (
          <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            Al confirmar, los documentos que van se redactan de nuevo. Sus puntos por revisar y los cambios que pediste en cada uno empiezan de cero. Los Word de ahora quedan como versión anterior.
          </p>
        )}
        {!mga.trim() && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Si todavía no hay ID MGA, déjalo vacío. Hugo redacta igual y lo puedes agregar después.
          </p>
        )}
      </Paso>

      {/* Confirmación y envío */}
      <div className="sticky bottom-0 z-10 space-y-3 rounded-b-2xl border-t border-slate-200/70 bg-white/95 px-4 py-3.5 backdrop-blur @xl:px-5 dark:border-white/10 dark:bg-slate-900/95">
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Van {totalSeleccionados} documentos</p>
            <p className="mt-0.5 hidden text-xs text-slate-500 @xl:block dark:text-slate-400">
              Hugo los redacta y los deja en el expediente. Si los haces en Claude, quedan esperando hasta que los entregues desde allá.
            </p>
          </div>
          {/* El de Hugo va primero en el código: Enter en un campo pulsa el primer botón. */}
          <div className="flex flex-row-reverse flex-wrap items-center justify-end gap-2">
            <button
              type="submit"
              value="hugo"
              disabled={pendiente}
              className="boton-marca inline-flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm font-semibold transition-transform hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <FileCheck2 size={15} />
              {pendiente ? "Enviando…" : "Confirmar y redactar"}
            </button>
            <button
              type="submit"
              value="claude"
              disabled={pendiente}
              className="inline-flex cursor-pointer items-center rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/10"
            >
              Redactar en Claude
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function Paso({ numero, titulo, ayuda, children }: { numero: number; titulo: string; ayuda: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`paso-${numero}`} className="min-w-0 space-y-4 border-b border-slate-200/70 p-4 last-of-type:border-b-0 @xl:p-5 dark:border-white/8">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold tabular-nums text-white dark:bg-blue-500">{numero}</span>
        <div className="min-w-0">
          <h3 id={`paso-${numero}`} className="text-base leading-6 font-semibold text-slate-900 dark:text-slate-100">{titulo}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{ayuda}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function SelectorGrupo({
  tipo,
  items,
  municipiosDisponibles,
  onAlternar,
  onAgregar,
  onQuitar,
}: {
  tipo: TipoGrupo;
  items: ItemGrupo[];
  municipiosDisponibles: readonly string[] | null;
  onAlternar: (clave: string) => void;
  onAgregar: (texto: string) => void;
  onQuitar: (clave: string) => void;
}) {
  const [agregando, setAgregando] = useState(false);
  const [nuevoValor, setNuevoValor] = useState("");
  const meta = META_GRUPO[tipo];
  const Icono = meta.icono;

  const seleccionados = items.filter((i) => i.seleccionado).length;
  const clavesActuales = new Set(items.map((i) => i.clave));
  const opcionesMunicipios = municipiosDisponibles
    ? municipiosDisponibles.filter((m) => !clavesActuales.has(claveEncabezado(m)))
    : null;

  const confirmarNuevo = () => {
    if (nuevoValor.trim().length < 2) return;
    onAgregar(nuevoValor);
    setNuevoValor("");
    setAgregando(false);
  };

  return (
    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 dark:border-white/8 dark:bg-white/[0.015]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Icono size={15} className="shrink-0 text-slate-600 dark:text-slate-300" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{meta.titulo}</h4>
            {items.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                  seleccionados > 0
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                    : "bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-400",
                )}
              >
                {seleccionados} de {items.length}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{items.length > 0 ? meta.ayuda : "Hugo no propuso ninguno con lo que hay en el expediente."}</p>
        </div>

        {/* Selector de municipio (sin escribir) para étnicos, o botón + Agregar para otros grupos */}
        {opcionesMunicipios ? (
          opcionesMunicipios.length > 0 && (
            <div className="shrink-0">
              <GlideSelect
                ariaLabel="Agregar municipio del proyecto"
                size="sm"
                align="right"
                menuWidth={220}
                searchable
                placeholder="Agregar municipio"
                options={opcionesMunicipios}
                value=""
                onChange={(value) => {
                  if (value) onAgregar(value);
                }}
              />
            </div>
          )
        ) : (
          !agregando && (
            <button
              type="button"
              onClick={() => setAgregando(true)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Plus size={12} />
              {meta.botonAgregar}
            </button>
          )
        )}
      </div>

      {/* Campo inline discreto solo cuando el usuario decide agregar uno personalizado */}
      {agregando && !opcionesMunicipios && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200/80 bg-white p-2.5 dark:border-blue-400/20 dark:bg-slate-900/70">
          <input
            type="text"
            value={nuevoValor}
            onChange={(e) => setNuevoValor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                confirmarNuevo();
              }
            }}
            placeholder={meta.placeholder}
            maxLength={200}
            className="min-w-48 flex-1 bg-transparent px-1.5 py-1 text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={nuevoValor.trim().length < 2}
            onClick={confirmarNuevo}
            className="cursor-pointer rounded-full bg-blue-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Agregar
          </button>
          <button
            type="button"
            onClick={() => {
              setAgregando(false);
              setNuevoValor("");
            }}
            className="cursor-pointer rounded-full px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* Lista de tarjetas con checkbox */}
      {items.length > 0 && (
        <div className="mt-3 grid gap-2.5 @xl:grid-cols-2">
          {items.map((item) => (
            <TarjetaOpcion
              key={item.clave}
              item={item}
              onAlternar={() => onAlternar(item.clave)}
              onQuitar={!item.propuesto ? () => onQuitar(item.clave) : null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TarjetaOpcion({
  item,
  onAlternar,
  onQuitar,
}: {
  item: ItemGrupo;
  onAlternar: () => void;
  onQuitar: (() => void) | null;
}) {
  const [expandido, setExpandido] = useState(false);
  const motivoLargo = (item.motivo?.length ?? 0) > 150;

  return (
    <div
      className={cn(
        "min-w-0 rounded-xl border p-3 transition-all",
        item.seleccionado
          ? "border-blue-200/90 bg-white shadow-2xs ring-1 ring-blue-500/10 dark:border-blue-400/30 dark:bg-blue-500/[0.06]"
          : "border-slate-200/70 bg-slate-50/70 opacity-75 dark:border-white/8 dark:bg-white/[0.015]",
      )}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={item.seleccionado}
          onClick={onAlternar}
          className={cn(
            "mt-0.5 flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors",
            item.seleccionado
              ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
              : "border-slate-300 bg-white hover:border-blue-400 dark:border-white/25 dark:bg-slate-900",
          )}
        >
          {item.seleccionado && <Check size={12} strokeWidth={2.75} />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={onAlternar}
              className={cn(
                "min-w-0 cursor-pointer text-left text-xs font-semibold leading-snug break-words [overflow-wrap:anywhere]",
                item.seleccionado
                  ? "text-slate-900 dark:text-slate-100"
                  : "text-slate-500 line-through dark:text-slate-400",
              )}
            >
              {item.ambito}
            </button>
            {onQuitar && (
              <button
                type="button"
                onClick={onQuitar}
                title="Quitar de la lista"
                className="shrink-0 cursor-pointer rounded-md p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {item.propuesto ? (
              <span className="inline-flex items-center gap-x-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 shrink-0 rounded-full", item.seleccionado ? "bg-blue-600 dark:bg-blue-400" : "bg-amber-500 dark:bg-amber-400")}
                />
                {item.seleccionado ? "Propuesto por Hugo" : "Excluido"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-x-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                Agregado por el equipo
              </span>
            )}
          </div>

          {item.motivo && (
            <div className="mt-2">
              <p
                className={cn(
                  "min-w-0 break-words [overflow-wrap:anywhere] text-[11px] leading-relaxed text-slate-600 dark:text-slate-300",
                  !expandido && motivoLargo && "line-clamp-2",
                )}
              >
                {item.motivo}
              </p>
              {motivoLargo && (
                <button
                  type="button"
                  onClick={() => setExpandido((v) => !v)}
                  className="mt-1 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-300"
                >
                  {expandido ? "Ver menos" : "Ver sustento completo"}
                  <ChevronDown
                    size={12}
                    className={cn("transition-transform duration-150", expandido && "rotate-180")}
                  />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
