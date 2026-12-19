import { CheckCircle2, CircleAlert } from "lucide-react";
import type { SeveridadObservacion } from "@/db/schema/ideaciones";
import type { Dato, ModeloMga, NodoArbolMga, ProductoMga, Respaldo } from "@/db/schema/modelos-mga";
import { formatoFechaCorta } from "@/lib/formato";
import type { ObservacionModelo } from "../domain/coherencia";
import type { VistaModelo } from "../server/obtener-vista-modelo";
import { BotonArmarModelo } from "./boton-armar-modelo";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";
const SUBTITULO = "text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400";
const VACIO = "text-sm text-slate-400 italic dark:text-slate-500";

const MOTIVOS = { declarar_listo: "Al declararlo listo", radicar: "Al radicarlo" } as const;
const INSTRUMENTOS = {
  pnd: "Plan Nacional de Desarrollo",
  departamental: "Plan departamental",
  municipal: "Plan municipal",
  sectorial: "Política sectorial",
  reconstruccion: "Plan de reconstrucción",
} as const;
const ETAPAS = { preinversion: "Preinversión", inversion: "Inversión", operacion: "Operación" } as const;

/**
 * El modelo MGA del proyecto, de solo lectura: identificación, sitios y cadena
 * de valor, cada cifra con su respaldo. Se arma desde la idea aprobada, los
 * árboles del documento técnico y el presupuesto. `editable` permite volver a
 * armarlo cuando una fuente cambió.
 */
export function PanelModeloMga({ proyectoId, vista, editable }: { proyectoId: string; vista: VistaModelo; editable: boolean }) {
  const { fila, versiones, desactualizado } = vista;

  if (!fila) {
    return (
      <div className={`${TARJETA} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {vista.hayFuentes
            ? "El modelo todavía no se ha armado. Sale de la idea aprobada, el documento técnico y el presupuesto."
            : "Se arma solo al aprobar la idea, con lo que haya del documento técnico y del presupuesto."}
        </p>
        {editable && vista.hayFuentes && <BotonArmarModelo proyectoId={proyectoId} primeraVez />}
      </div>
    );
  }

  const { modelo } = fila;
  return (
    <div className="space-y-4">
      <div className={`${TARJETA} flex flex-wrap items-start justify-between gap-3`}>
        <div className="min-w-0 space-y-1 text-sm text-slate-600 dark:text-slate-300">
          <p>
            Versión {fila.version}, actualizada el {formatoFechaCorta(fila.updatedAt)}. Armada con {fuentesTexto(fila.fuentes)}.
          </p>
          {versiones.length > 0 && (
            <p className="flex flex-wrap gap-x-3">
              {versiones.map((v) => (
                <span key={v.id}>
                  Foto {MOTIVOS[v.motivo].toLowerCase()} (versión {v.version}, {formatoFechaCorta(v.creadaEn)})
                </span>
              ))}
            </p>
          )}
          {desactualizado && (
            <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <CircleAlert size={14} className="shrink-0" />
              La idea, el documento técnico o el presupuesto cambiaron después del último armado.
            </p>
          )}
        </div>
        {editable && <BotonArmarModelo proyectoId={proyectoId} primeraVez={false} />}
      </div>

      <Coherencia observaciones={vista.coherencia} />
      <Identificacion modelo={modelo} />
      <Sitios modelo={modelo} />
      <CadenaValor modelo={modelo} />
    </div>
  );
}

function fuentesTexto(fuentes: { ideacionId: string | null; formulacionId: string | null; presupuestoVersion: number | null }) {
  const partes = [
    fuentes.ideacionId && "la idea aprobada",
    fuentes.formulacionId && "los árboles del documento técnico",
    fuentes.presupuestoVersion !== null && "el presupuesto",
  ].filter((p): p is string => Boolean(p));
  if (partes.length === 0) return "lo que había";
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}

const SEVERIDAD: Record<SeveridadObservacion, { texto: string; color: string }> = {
  alta: { texto: "Grave", color: "text-red-600 dark:text-red-400" },
  media: { texto: "Media", color: "text-amber-600 dark:text-amber-400" },
  baja: { texto: "Leve", color: "text-slate-400 dark:text-slate-500" },
};

/** Lo que dicen las comprobaciones de coherencia, de la más grave a la más leve. */
function Coherencia({ observaciones }: { observaciones: ObservacionModelo[] }) {
  if (observaciones.length === 0) {
    return (
      <div className={`${TARJETA} flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300`}>
        <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        Coherente: cada causa tiene su objetivo, cada objetivo su producto y la población no se contradice.
      </div>
    );
  }
  const graves = observaciones.filter((o) => o.severidad === "alta").length;
  return (
    <div className={`${TARJETA} space-y-3`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Coherencia</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {observaciones.length === 1 ? "Una observación" : `${observaciones.length} observaciones`}
          {graves > 0 && `, ${graves === 1 ? "una grave" : `${graves} graves`}`}. La comprueba el código, sin Hugo.
        </p>
      </div>
      <ul className="space-y-2">
        {observaciones.map((o, i) => (
          <li key={`${o.codigo}-${o.refId ?? i}`} className="flex items-start gap-2.5">
            <CircleAlert size={14} className={`mt-0.5 shrink-0 ${SEVERIDAD[o.severidad].color}`} aria-label={SEVERIDAD[o.severidad].texto} />
            <div className="min-w-0 text-sm">
              <p className="text-slate-800 dark:text-slate-200">{o.detalle}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{o.sugerencia}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Identificacion({ modelo }: { modelo: ModeloMga }) {
  const { problema, causas, efectos, poblacion, objetivoGeneral, objetivosEspecificos, alineacion } = modelo.identificacion;
  const textoCausa = new Map(causas.map((c) => [c.id, c.texto]));
  return (
    <div className={`${TARJETA} space-y-5`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Identificación</h3>

      <div className="space-y-1">
        <p className={SUBTITULO}>Problema central</p>
        {problema.enunciado ? <p className="text-sm text-slate-800 dark:text-slate-200">{problema.enunciado}</p> : <p className={VACIO}>Sin enunciar</p>}
        <FilaDato
          etiqueta="Magnitud"
          dato={problema.magnitud}
          valor={(m) => `${m.cantidad.toLocaleString("es-CO")} ${m.unidad} en ${m.anio}`}
        />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Arbol titulo="Causas" nodos={causas} />
        <Arbol titulo="Efectos" nodos={efectos} />
      </div>

      <div className="space-y-2">
        <p className={SUBTITULO}>Objetivos</p>
        {objetivoGeneral ? <p className="text-sm text-slate-800 dark:text-slate-200">{objetivoGeneral}</p> : <p className={VACIO}>Sin objetivo general</p>}
        {objetivosEspecificos.length === 0 ? (
          <p className={VACIO}>Sin objetivos específicos</p>
        ) : (
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-800 dark:text-slate-200">
            {objetivosEspecificos.map((o) => (
              <li key={o.id}>
                {o.texto}
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {o.causaIds.length > 0 ? `Atiende ${o.causaIds.map((id) => `"${textoCausa.get(id) ?? id}"`).join(", ")}` : "Sin causa vinculada"}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="space-y-1">
        <p className={SUBTITULO}>Población</p>
        {poblacion.descripcion && <p className="text-sm text-slate-800 dark:text-slate-200">{poblacion.descripcion}</p>}
        <FilaDato etiqueta="Afectada" dato={poblacion.afectada} valor={personas} />
        <FilaDato etiqueta="Objetivo" dato={poblacion.objetivo} valor={personas} />
      </div>

      <div className="space-y-1">
        <p className={SUBTITULO}>Alineación</p>
        {alineacion.length === 0 ? (
          <p className={VACIO}>Sin instrumentos de planeación</p>
        ) : (
          <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-200">
            {alineacion.map((a) => (
              <li key={a.id}>
                <span className="font-medium">{INSTRUMENTOS[a.instrumento]}.</span> {a.programa}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const personas = (n: number) => `${n.toLocaleString("es-CO")} personas`;

function Arbol({ titulo, nodos }: { titulo: string; nodos: NodoArbolMga[] }) {
  const directos = nodos.filter((n) => n.padreId === null);
  return (
    <div className="space-y-1">
      <p className={SUBTITULO}>{titulo}</p>
      {directos.length === 0 ? (
        <p className={VACIO}>Sin {titulo.toLowerCase()}</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800 dark:text-slate-200">
          {directos.map((d) => {
            const hijos = nodos.filter((n) => n.padreId === d.id);
            return (
              <li key={d.id}>
                {d.texto}
                {hijos.length > 0 && (
                  <ul className="mt-1 list-[circle] space-y-0.5 pl-5 text-slate-600 dark:text-slate-300">
                    {hijos.map((h) => (
                      <li key={h.id}>{h.texto}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Sitios({ modelo }: { modelo: ModeloMga }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sitios de intervención</h3>
      {modelo.sitios.length === 0 ? (
        <p className={VACIO}>Sin sitios. Salen de los municipios del proyecto.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {modelo.sitios.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <span className="text-sm text-slate-800 dark:text-slate-200">
                {s.nombre}
                {s.nombre !== s.municipio && <span className="text-slate-500 dark:text-slate-400">, {s.municipio}</span>}
                {s.codigoOficial && <span className="text-slate-500 dark:text-slate-400"> (código {s.codigoOficial})</span>}
              </span>
              <FilaDato etiqueta="Beneficiarios" dato={s.beneficiarios} valor={personas} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CadenaValor({ modelo }: { modelo: ModeloMga }) {
  const { productos } = modelo.preparacion;
  const sitios = new Map(modelo.sitios.map((s) => [s.id, s.nombre]));
  const grupos = [
    ...modelo.identificacion.objetivosEspecificos.map((o) => ({ id: o.id, titulo: o.texto, productos: productos.filter((p) => p.objetivoId === o.id) })),
    { id: "sin-objetivo", titulo: "Sin objetivo vinculado", productos: productos.filter((p) => p.objetivoId === null) },
  ].filter((g) => g.id !== "sin-objetivo" || g.productos.length > 0);

  return (
    <div className={`${TARJETA} space-y-4`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Cadena de valor</h3>
      {productos.length === 0 && grupos.length === 0 ? (
        <p className={VACIO}>Sin objetivos ni productos.</p>
      ) : (
        grupos.map((g) => (
          <div key={g.id} className="space-y-2">
            <p className={SUBTITULO}>{g.titulo}</p>
            {g.productos.length === 0 ? (
              <p className={VACIO}>Sin productos</p>
            ) : (
              <ul className="space-y-3">
                {g.productos.map((p) => (
                  <Producto key={p.id} producto={p} sitios={sitios} />
                ))}
              </ul>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function Producto({ producto, sitios }: { producto: ProductoMga; sitios: Map<string, string> }) {
  const detalles = [
    producto.codigoDnp ? `Código DNP ${producto.codigoDnp}` : "Sin código DNP",
    producto.unidad ? `Unidad ${producto.unidad}` : null,
    producto.componenteId ? "Costeado en el presupuesto" : "Sin componente del presupuesto",
    producto.sitioIds.length > 0 ? `En ${producto.sitioIds.map((id) => sitios.get(id) ?? id).join(", ")}` : "Sin sitio",
  ].filter((d): d is string => Boolean(d));
  return (
    <li className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{producto.nombre}</p>
      <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500 dark:text-slate-400">
        {detalles.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </p>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <p className={SUBTITULO}>Indicadores</p>
          {producto.indicadores.length === 0 ? (
            <p className={VACIO}>Sin indicadores</p>
          ) : (
            <ul className="space-y-1">
              {producto.indicadores.map((i) => (
                <li key={i.id} className="text-sm text-slate-800 dark:text-slate-200">
                  {i.nombre}
                  <FilaDato etiqueta="Meta" dato={i.meta} valor={(n) => `${n.toLocaleString("es-CO")}${i.unidad ? ` ${i.unidad}` : ""}`} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-1">
          <p className={SUBTITULO}>Actividades</p>
          {producto.actividades.length === 0 ? (
            <p className={VACIO}>Sin actividades</p>
          ) : (
            <ul className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              {producto.actividades.map((a) => (
                <li key={a.id}>
                  {a.nombre} <span className="text-xs text-slate-500 dark:text-slate-400">({ETAPAS[a.etapa]})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}

/** Una cifra del modelo con su respaldo: un punto de color y lo que se sabe de su origen. */
function FilaDato<T>({ etiqueta, dato, valor }: { etiqueta: string; dato: Dato<T>; valor: (v: T) => string }) {
  const { color, texto } = respaldoTexto(dato.respaldo);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      <span className="text-slate-500 dark:text-slate-400">{etiqueta}</span>
      {dato.valor === null ? <span className={VACIO}>Falta</span> : <span className="text-slate-800 dark:text-slate-200">{valor(dato.valor)}</span>}
      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={texto}>
        <span className={`size-1.5 rounded-full ${color}`} aria-hidden />
        {texto}
      </span>
    </p>
  );
}

function respaldoTexto(respaldo: Respaldo): { color: string; texto: string } {
  const cita = (c: { documento: string; pagina: number | null }) => (c.pagina ? `${c.documento}, página ${c.pagina}` : c.documento);
  switch (respaldo.tipo) {
    case "con_fuente":
      return { color: "bg-emerald-500", texto: `Con fuente: ${cita(respaldo.cita)}` };
    case "confirmado":
      return { color: "bg-sky-500", texto: respaldo.cita ? `Confirmado con ${cita(respaldo.cita)}` : "Confirmado por el equipo" };
    case "sin_respaldo":
      return { color: "bg-amber-500", texto: respaldo.nota ? `Sin respaldo. Hugo citó ${respaldo.nota}` : "Sin respaldo" };
  }
}
