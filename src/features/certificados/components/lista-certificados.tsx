"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Building2, CheckCircle2, ChevronDown, CircleDashed, Clock, Download, Landmark, ListChecks, Loader2, PencilLine, ReceiptText, Search, ShieldCheck, Users, X } from "lucide-react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { claveEncabezado } from "@/lib/libros";
import { cn } from "@/lib/utils";
import type { CertificadoListado } from "../data/listar-certificados";
import type { Alcance } from "../domain/catalogo";
import { esperaAClaude, redactadoEnClaude } from "../domain/entrega";
import { sinTerminar } from "../domain/estados";
import { gruposDePuntos, porResolver, type PendienteListado } from "../domain/pendientes";
import { BOTON_SECUNDARIO } from "./clases-boton";
import { AgregarCertificado, PedirCambio, QuitarCertificado, RedactarFaltantes, RedactarUno } from "./redactar-certificados";

export type FilaLista = { id: string; nombre: string; firma: string; certificado: CertificadoListado | null };
export type GrupoLista = {
  id: string;
  titulo: string;
  firma: string;
  /** Si Hugo decide si va: solo esos se quitan, se devuelven o se agregan. */
  propuesto: boolean;
  alcance: Alcance;
  opciones: string[] | null;
  filas: FilaLista[];
};

type Filtro = "todos" | "por_revisar" | "sin_word" | "sin_puntos" | "quitados";
type Permisos = { proyectoId: string; activo: boolean; puedeCambiar: boolean };

const ABRIR_LECTOR = "certificados:revisar-puntos";
const ANCLA = "scroll-mt-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px)+0.75rem)]";
const FOCO = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const ICONO_GRUPO: Record<string, typeof Building2> = { base: ShieldCheck, sectorial: Building2, alcalde: Landmark, etnico: Users, cotizacion: ReceiptText };
const ENLACE_DESCARGA =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

const puntosDe = (c: CertificadoListado | null) => (c?.estado === "listo" ? porResolver(c.pendientes) : 0);

/** Abre el lector de puntos desde cualquier parte de la página. Se manda a sí mismo para recuperar el foco al cerrar: Safari no enfoca un botón al pulsarlo. */
export function BotonRevisarPuntos({ className, children }: { className: string; children: ReactNode }) {
  return (
    <button type="button" className={cn("cursor-pointer", className)} onClick={(e) => window.dispatchEvent(new CustomEvent(ABRIR_LECTOR, { detail: e.currentTarget }))}>
      {children}
    </button>
  );
}

function cumple({ certificado: c }: FilaLista, filtro: Filtro) {
  if (filtro === "quitados") return !!c?.descartado;
  if (c?.descartado) return false;
  if (filtro === "todos") return true;
  if (filtro === "por_revisar") return puntosDe(c) > 0;
  const falta = !c || sinTerminar(c);
  return filtro === "sin_word" ? falta : !falta && puntosDe(c) === 0;
}

/** Todos los documentos del paquete en una sola lista: se filtran, se buscan sin tildes y cada uno se abre en su fila. */
export function ListaCertificados({ grupos, planListo, ...permisos }: Permisos & { grupos: GrupoLista[]; planListo: boolean }) {
  const [filtroElegido, setFiltro] = useState<Filtro>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  const [leyendo, setLeyendo] = useState<string | null>(null);
  const volverA = useRef<HTMLElement | null>(null);

  const filas = grupos.flatMap((g) => g.filas);
  const conPuntos = filas.filter((f) => cumple(f, "por_revisar"));
  const puntos = conPuntos.reduce((n, f) => n + puntosDe(f.certificado), 0);
  const primero = conPuntos[0]?.id ?? null;

  useEffect(() => {
    const abrir = (e: Event) => {
      volverA.current = (e as CustomEvent<HTMLElement>).detail;
      setLeyendo(primero);
    };
    window.addEventListener(ABRIR_LECTOR, abrir);
    return () => window.removeEventListener(ABRIR_LECTOR, abrir);
  }, [primero]);

  const cuenta = (f: Filtro) => filas.filter((fila) => cumple(fila, f)).length;
  const filtros = (
    [
      ["todos", "Todos"],
      ["por_revisar", "Por revisar"],
      ["sin_word", "Sin Word"],
      ["sin_puntos", "Sin puntos"],
      ["quitados", "Quitados"],
    ] as const
  )
    .map(([id, texto]) => ({ id, texto, n: cuenta(id) }))
    .filter((f) => f.id === "todos" || f.n > 0);
  // Un filtro que se queda sin documentos desaparece: la lista vuelve a mostrarlos todos.
  const filtro = filtros.some((f) => f.id === filtroElegido) ? filtroElegido : "todos";

  const buscado = claveEncabezado(busqueda);
  const loMencionan = (c: CertificadoListado | null) => (buscado && c?.estado === "listo" ? c.pendientes.filter((p) => claveEncabezado(p.texto).includes(buscado)).length : 0);
  const visibles = grupos.map((g) => ({
    grupo: g,
    filas: g.filas.filter((f) => cumple(f, filtro) && (!buscado || claveEncabezado(f.nombre).includes(buscado) || loMencionan(f.certificado) > 0)),
  }));
  const hayFiltro = filtro !== "todos" || !!buscado;
  const total = visibles.reduce((n, v) => n + v.filas.length, 0);

  const alternar = (id: string) =>
    setAbiertos((antes) => {
      const ahora = new Set(antes);
      if (!ahora.delete(id)) ahora.add(id);
      return ahora;
    });

  return (
    <section aria-labelledby="titulo-documentos" className="space-y-4">
      {leyendo && conPuntos.length > 0 && (
        <LectorDePuntos
          filas={conPuntos}
          total={puntos}
          actual={leyendo}
          ir={setLeyendo}
          cerrar={() => {
            setLeyendo(null);
            volverA.current?.focus();
          }}
          {...permisos}
        />
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 id="titulo-documentos" className="text-base font-semibold text-slate-900 dark:text-slate-100">Documentos del paquete</h3>
          {puntos > 0 && (
            <BotonRevisarPuntos className={BOTON_SECUNDARIO}>
              <ListChecks size={14} />
              {puntos === 1 ? "Revisar 1 punto" : `Revisar los ${puntos} puntos`}
            </BotonRevisarPuntos>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filtrar documentos" className="flex flex-wrap gap-1.5">
            {filtros.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  FOCO,
                  filtro === f.id
                    ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
                    : "border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white",
                )}
              >
                {f.texto}
                <span className="tabular-nums opacity-75">{f.n}</span>
              </button>
            ))}
          </div>
          <label className="relative min-w-52 flex-1">
            <span className="sr-only">Buscar en los documentos y sus puntos</span>
            <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Busca un municipio o un tema"
              className="w-full rounded-full border border-slate-200/90 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
            />
          </label>
        </div>
        <p role="status" className="sr-only">{hayFiltro ? (total === 1 ? "1 documento" : `${total} documentos`) : ""}</p>
      </div>

      {hayFiltro && total === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:text-slate-400">
          <p>Ningún documento coincide.</p>
          <button type="button" onClick={() => { setBusqueda(""); setFiltro("todos"); }} className={cn("mt-1 cursor-pointer rounded font-medium text-blue-700 hover:underline dark:text-blue-300", FOCO)}>
            Ver todos
          </button>
        </div>
      ) : (
        visibles
          .filter((v) => !hayFiltro || v.filas.length > 0)
          .map(({ grupo, filas: suyas }) => {
            const Icono = ICONO_GRUPO[grupo.id] ?? Building2;
            const activos = grupo.filas.filter((f) => !f.certificado?.descartado);
            return (
              <section key={grupo.id} aria-label={grupo.titulo} className="min-w-0 rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icono size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden />
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold break-words text-slate-900 dark:text-slate-100">
                        {grupo.titulo} <span className="ml-1 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">{suyas.length}</span>
                      </h4>
                      {grupo.firma && <p className="text-xs text-slate-500 dark:text-slate-400">{grupo.firma}</p>}
                    </div>
                  </div>
                  {permisos.puedeCambiar && !hayFiltro && (
                    <div className="flex flex-wrap items-center gap-2">
                      <RedactarFaltantes
                        proyectoId={permisos.proyectoId}
                        tipos={[...new Set(activos.flatMap((f) => (f.certificado ? [f.certificado.tipo] : [])))]}
                        faltan={activos.filter((f) => f.certificado && sinTerminar(f.certificado)).length}
                      />
                      {grupo.propuesto && <AgregarCertificado proyectoId={permisos.proyectoId} tipo={grupo.id} alcance={grupo.alcance} opciones={grupo.opciones} />}
                    </div>
                  )}
                </div>
                {suyas.length > 0 ? (
                  <ul className="divide-y divide-slate-200/70 border-t border-slate-200/70 dark:divide-white/8 dark:border-white/8">
                    {suyas.map((f) => (
                      <Fila key={f.id} fila={f} grupo={grupo} abierta={abiertos.has(f.id)} alternar={() => alternar(f.id)} menciones={loMencionan(f.certificado)} {...permisos} />
                    ))}
                  </ul>
                ) : (
                  <p className="border-t border-slate-200/70 px-4 py-3 text-xs text-slate-500 dark:border-white/8 dark:text-slate-400">
                    {grupo.filas.length > 0 ? "El equipo lo quitó del paquete. Está en Quitados." : planListo ? "Hugo no lo propuso con lo que hay en el expediente." : "Hugo decide si va al leer el expediente."}
                  </p>
                )}
              </section>
            );
          })
      )}
    </section>
  );
}

function Fila({ fila, grupo, abierta, alternar, menciones, proyectoId, activo, puedeCambiar }: Permisos & { fila: FilaLista; grupo: GrupoLista; abierta: boolean; alternar: () => void; menciones: number }) {
  const { certificado: c, nombre } = fila;
  const quitado = !!c?.descartado;
  const detalle = `detalle-${fila.id}`;
  return (
    <li className={cn("min-w-0", c?.estado === "redactando" && !quitado && "bg-blue-50/60 dark:bg-blue-500/10")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        <button
          type="button"
          disabled={!c || quitado}
          aria-expanded={c && !quitado ? abierta : undefined}
          aria-controls={abierta ? detalle : undefined}
          onClick={alternar}
          className={cn("group flex min-w-0 flex-1 basis-60 items-start gap-3 rounded-lg text-left", c && !quitado && "cursor-pointer", FOCO)}
        >
          <ChevronDown size={16} className={cn("mt-0.5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none", !abierta && "-rotate-90", (!c || quitado) && "invisible")} aria-hidden />
          <span className="mt-0.5 shrink-0"><IconoDocumento nombre="x.docx" /></span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className={cn("block text-sm font-medium break-words text-slate-900 dark:text-slate-100", c && !quitado && "group-hover:text-blue-700 dark:group-hover:text-blue-300")}>{nombre}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {quitado ? <span className="text-xs text-slate-500 dark:text-slate-400">Quitado por el equipo</span> : <Estado certificado={c} />}
              {menciones > 0 && <span className="text-[11px] text-blue-700 dark:text-blue-300">{menciones === 1 ? "1 punto lo menciona" : `${menciones} puntos lo mencionan`}</span>}
            </span>
          </span>
        </button>
        {quitado
          ? !activo && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar={false} />
          : c && (
              <div className="flex flex-wrap items-center gap-1.5 pl-14 @xl:pl-0">
                {puedeCambiar && sinTerminar(c) && <RedactarUno proyectoId={proyectoId} certificadoId={c.id} />}
                <DescargaWord proyectoId={proyectoId} certificado={c} />
              </div>
            )}
      </div>
      {c && abierta && !quitado && (
        <div id={detalle} className="space-y-3 px-4 pb-4 @xl:pl-[4.25rem]">
          {c.motivo && grupo.propuesto && (
            <p className="text-xs leading-relaxed break-words text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
              <span className="font-semibold text-slate-800 dark:text-slate-100">Por qué va. </span>
              {c.motivo}
            </p>
          )}
          {!(c.motivo && grupo.propuesto) && <p className="text-xs text-slate-600 dark:text-slate-300">{fila.firma}</p>}
          {sinTerminar(c) && <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{queSigue(c, activo, puedeCambiar)}</p>}
          {c.estado === "listo" && <Puntos puntos={c.pendientes} />}
          <Fuentes certificado={c} />
          <Acciones certificado={c} proyectoId={proyectoId} activo={activo} puedeCambiar={puedeCambiar} propuesto={grupo.propuesto} />
        </div>
      )}
    </li>
  );
}

/** Qué hacer con un documento sin terminar, para que su fila nunca se abra vacía. */
function queSigue(c: CertificadoListado, activo: boolean, puedeCambiar: boolean) {
  const falta = c.documento ? "El Word que ves es el anterior, Hugo no terminó el nuevo." : "No tiene Word en el expediente.";
  if (activo) return c.estado === "pendiente" || c.estado === "redactando" ? "El Word aparece aquí cuando Hugo termine." : `${falta} Espera a que Hugo termine para redactarlo.`;
  if (!puedeCambiar) return `${falta} Para redactarlo con los datos de ahora, prepara una nueva propuesta desde la tarjeta de arriba.`;
  return `${falta} ${esperaAClaude(c) ? "Pídelo en tu conversación de Claude o pulsa Redactar para que lo haga Hugo." : "Pulsa Redactar y Hugo lo hace con lo que hay en el expediente."}`;
}

/**
 * Los puntos por revisar de todo el paquete, un documento a la vez y siempre en
 * el mismo lugar. Sigue al documento por su id: si un refresco lo saca de la
 * lista porque ya no tiene puntos, pasa al primero que quede.
 */
function LectorDePuntos({ filas, total, actual, ir, cerrar, proyectoId, activo, puedeCambiar }: Permisos & { filas: FilaLista[]; total: number; actual: string; ir: (id: string) => void; cerrar: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const caja = useRef<HTMLElement>(null);
  const i = Math.max(0, filas.findIndex((f) => f.id === actual));
  const { nombre, certificado: c, id } = filas[i];
  const desde = filas.slice(0, i).reduce((n, f) => n + puntosDe(f.certificado), 1);
  const hasta = desde + puntosDe(c) - 1;

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
    caja.current?.scrollIntoView({ block: "start" });
  }, [id]);

  const paso = (delta: number, texto: string, icono: ReactNode) => (
    <button type="button" disabled={!filas[i + delta]} onClick={() => ir(filas[i + delta].id)} className={cn(BOTON_SECUNDARIO, "disabled:cursor-not-allowed disabled:opacity-45")}>
      {delta < 0 && icono}
      {texto}
      {delta > 0 && icono}
    </button>
  );
  const navegacion = (
    <>
      {paso(-1, "Anterior", <ArrowLeft size={14} />)}
      {paso(1, "Siguiente", <ArrowRight size={14} />)}
    </>
  );

  return (
    <section
      ref={caja}
      aria-label="Revisar los puntos del paquete"
      onKeyDown={(e) => {
        // Escape en un campo es de quien está escribiendo un cambio.
        if (e.key === "Escape" && !(e.target as HTMLElement).closest("input, textarea")) cerrar();
      }}
      className={cn(ANCLA, "min-w-0 rounded-2xl border border-blue-200 bg-white shadow-md dark:border-blue-400/25 dark:bg-slate-900")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 px-4 py-3 @xl:px-5 dark:border-white/10">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Documento {i + 1} de {filas.length}, {desde === hasta ? `punto ${desde}` : `puntos ${desde} a ${hasta}`} de {total}
          </p>
          <h4 ref={titulo} tabIndex={-1} className="mt-0.5 text-base leading-snug font-semibold break-words text-slate-900 outline-none dark:text-slate-50">
            {nombre}
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="hidden items-center gap-1.5 @md:flex">{navegacion}</div>
          <button type="button" onClick={cerrar} aria-label="Cerrar la revisión" className={cn("cursor-pointer rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white", FOCO)}>
            <X size={16} />
          </button>
        </div>
      </div>
      {c && (
        <div className="space-y-4 px-4 py-4 @xl:px-5">
          <Puntos puntos={c.pendientes} />
          <Fuentes certificado={c} />
          <Acciones key={id} certificado={c} proyectoId={proyectoId} activo={activo} puedeCambiar={puedeCambiar} propuesto={false}>
            <DescargaWord proyectoId={proyectoId} certificado={c} />
          </Acciones>
        </div>
      )}
      <div className="sticky bottom-0 flex justify-between gap-2 rounded-b-2xl border-t border-slate-200/70 bg-white px-4 py-3 @md:hidden dark:border-white/10 dark:bg-slate-900">{navegacion}</div>
    </section>
  );
}

function DescargaWord({ proyectoId, certificado: c }: { proyectoId: string; certificado: CertificadoListado }) {
  if (!c.documento) return null;
  return (
    <a href={`/api/proyectos/${proyectoId}/documentos/${c.documento.id}`} title={`Descargar ${c.documento.nombre}`} className={ENLACE_DESCARGA}>
      <Download size={13} />
      {c.estado === "listo" ? "Word" : "Word anterior"}
    </a>
  );
}

function Acciones({ certificado: c, proyectoId, activo, puedeCambiar, propuesto, children }: Permisos & { certificado: CertificadoListado; propuesto: boolean; children?: ReactNode }) {
  const excel = c.tipo === "cotizacion" && c.estado === "listo" && c.documento?.versionId === c.versionGeneradaId;
  return (
    <div className="flex flex-wrap items-start gap-2">
      {children}
      {excel && (
        <a href={`/api/proyectos/${proyectoId}/certificados/${c.id}/excel`} title="Descargar el Excel que llena el proveedor, con el cuadro, las fichas y los lugares de entrega" className={ENLACE_DESCARGA}>
          <Download size={13} />
          Excel del proveedor
        </a>
      )}
      {puedeCambiar && <PedirCambio proyectoId={proyectoId} certificadoId={c.id} indicaciones={c.indicaciones} editadoAMano={c.estado === "listo" && !!c.documento && c.documento.versionId !== c.versionGeneradaId} />}
      {!activo && propuesto && <QuitarCertificado proyectoId={proyectoId} certificadoId={c.id} quitar />}
    </div>
  );
}

function Fuentes({ certificado: c }: { certificado: CertificadoListado }) {
  if (c.estado !== "listo" || c.fuentes.length === 0) return null;
  return (
    <p className="text-[11px] leading-relaxed break-words text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">
      {redactadoEnClaude(c) ? "Documentos que citó Claude" : "Documentos que leyó Hugo"}: {c.fuentes.join(", ")}.
    </p>
  );
}

const GRUPO_PUNTOS = {
  firma: { titulo: "Resolver antes de firmar", ayuda: null, color: "text-rose-700 dark:text-rose-300", punto: "bg-rose-500" },
  sinClasificar: { titulo: "Sin clasificar", ayuda: "Son de antes de que Hugo dijera quién resuelve cada punto. Puede haber alguno que impida firmar.", color: "text-amber-800 dark:text-amber-200", punto: "bg-amber-500" },
  equipo: { titulo: "Por revisar con el equipo", ayuda: null, color: "text-slate-800 dark:text-slate-100", punto: "bg-slate-400" },
  entidad: { titulo: "Lo completa quien firma", ayuda: null, color: "text-slate-600 dark:text-slate-300", punto: "bg-slate-300 dark:bg-slate-600" },
} as const;

function Puntos({ puntos }: { puntos: readonly PendienteListado[] }) {
  return gruposDePuntos(puntos).map(({ grupo, puntos: suyos }) => {
    const g = GRUPO_PUNTOS[grupo];
    return (
      <div key={grupo}>
        <p className={cn("text-xs font-semibold", g.color)}>
          {g.titulo} <span className="ml-0.5 font-medium tabular-nums opacity-70">{suyos.length}</span>
        </p>
        {g.ayuda && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{g.ayuda}</p>}
        <ul className="mt-1.5 max-w-[80ch] space-y-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
          {suyos.map((p, i) => (
            <li key={`${i}-${p.texto}`} className="flex items-start gap-2.5">
              <span className={cn("mt-[0.55em] size-1.5 shrink-0 rounded-full", g.punto)} aria-hidden />
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{p.texto}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}

/** Lo que falta en una frase: lo que impide firmar manda sobre lo demás. */
function textoBorrador(pendientes: readonly PendienteListado[]) {
  const firma = pendientes.filter((p) => p.clase === "firma").length;
  if (firma) return `${firma} por resolver antes de firmar`;
  const equipo = porResolver(pendientes);
  return equipo ? `${equipo} por revisar` : "Lo completa quien firma";
}

const GRIS = "bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300";
const AMBAR = "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300";
const ROJO = "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300";

function estadoDe(c: CertificadoListado | null): { color: string; icono: ReactNode; texto: string } {
  if (!c) return { color: GRIS, icono: <CircleDashed size={11} className="shrink-0" />, texto: "Sin redactar" };
  switch (c.estado) {
    case "pendiente":
      return { color: GRIS, icono: <Clock size={11} className="shrink-0" />, texto: "En cola" };
    case "redactando":
      return { color: "bg-blue-100/80 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300", icono: <><OrbeHugo className="size-3" /><Loader2 size={10} className="shrink-0 animate-spin motion-reduce:animate-none" /></>, texto: "Hugo lo está redactando…" };
    case "fallido":
      return c.error === DETENIDO_POR_EL_EQUIPO || esperaAClaude(c)
        ? { color: GRIS, icono: <CircleDashed size={11} className="shrink-0" />, texto: c.error ?? "" }
        : { color: ROJO, icono: <AlertCircle size={11} className="shrink-0" />, texto: `No se pudo redactar. ${c.error ?? ""}` };
    case "listo":
      if (!c.documento) return { color: AMBAR, icono: null, texto: "Falta el Word en el expediente. Vuelve a redactarlo." };
      if (c.versionGeneradaId !== c.documento.versionId) return { color: GRIS, icono: null, texto: "Versión sin revisión automática" };
      if (c.pendientes.length === 0) return { color: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300", icono: <CheckCircle2 size={11} className="shrink-0" />, texto: "Borrador para revisión" };
      return { color: c.pendientes.some((p) => p.clase === "firma") ? ROJO : AMBAR, icono: <PencilLine size={11} className="shrink-0" />, texto: textoBorrador(c.pendientes) };
  }
}

function Estado({ certificado: c }: { certificado: CertificadoListado | null }) {
  const { color, icono, texto } = estadoDe(c);
  return (
    <>
      <span className={cn("inline-flex items-center gap-1.5 rounded-2xl px-2 py-0.5 text-[11px] font-medium break-words", color)}>
        {icono}
        {texto}
      </span>
      {c && redactadoEnClaude(c) && <span className="text-[11px] text-slate-500 dark:text-slate-400">Redactado en Claude</span>}
    </>
  );
}
