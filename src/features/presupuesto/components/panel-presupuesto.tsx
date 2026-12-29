import type { ReactNode } from "react";
import { AlertTriangle, CalendarRange, Info, Loader2, ShieldAlert, Sparkles, Table2 } from "lucide-react";
import type { AiuPresupuesto, EquipoCosteado, FaseProyecto, OpcionVinculacion, Presupuesto } from "@/db/schema";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import { detenerArmado } from "../actions";
import { alertasPresupuesto, type AlertaPresupuesto } from "../domain/alertas";
import { calcularPresupuesto, TARIFA_GMF, TARIFA_IVA, type AiuCalculado, type EquipoCalculado, type PresupuestoCalculado } from "../domain/calculo";
import { resumenCronograma } from "../domain/cronograma";
import { pesos, porcentaje } from "../domain/pesos";
import type { VistaPresupuesto } from "../data/obtener-vista-presupuesto";
import { AgregarPartida, CeldaIva, OtrasCotizaciones, QuitarPartida, RecuperarCantidad } from "./acciones-partida";
import { BotonArmarPresupuesto } from "./boton-armar";
import { CeldaCifra } from "./celda-cifra";
import { CronogramaProyecto } from "./cronograma-proyecto";
import { DescargasPresupuesto } from "./descargas";
import { MatrizRiesgos } from "./matriz-riesgos";
import { LeyendaOrigen, OrigenCifra } from "./origen-cifra";
import { cifrasEstimadas, motivoPorEstimados } from "../domain/estimados";

type Proyecto = { id: string; opcion: OpcionVinculacion | null; fase: FaseProyecto | null; tipologia: string | null };

const SEVERIDAD = {
  alta: "bg-rose-500",
  media: "bg-amber-500",
  baja: "bg-slate-400",
} as const;

function Seccion({ icono, titulo, extra, children }: { icono: ReactNode; titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
        {icono}
        <h3>{titulo}</h3>
        {extra && <span className="ml-auto font-normal">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

function Cifra({ etiqueta, valor, detalle }: { etiqueta: string; valor: string; detalle?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#121824]">
      <p className="text-xs text-slate-500 dark:text-slate-400">{etiqueta}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{valor}</p>
      {detalle && <p className="text-[11px] text-slate-500 dark:text-slate-400">{detalle}</p>}
    </div>
  );
}

/** Las alertas que no son de un ítem: las de cada ítem se marcan en la tabla. */
function Alertas({ alertas }: { alertas: AlertaPresupuesto[] }) {
  const generales = alertas.filter((a) => !a.partidaId);
  const deItems = alertas.length - generales.length;
  if (alertas.length === 0) {
    return <p className="text-sm text-emerald-700 dark:text-emerald-400">Sin alertas: el presupuesto está completo y cumple la estructura de costos.</p>;
  }
  return (
    <ul className="space-y-2 text-sm">
      {generales.map((a, i) => (
        <li key={`${a.codigo}-${i}`} className="flex items-start gap-2.5">
          <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", SEVERIDAD[a.severidad])} aria-hidden="true" />
          <span className="text-slate-700 dark:text-slate-300">{a.mensaje}</span>
        </li>
      ))}
      {deItems > 0 && (
        <li className="flex items-start gap-2.5">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
          <span className="text-slate-700 dark:text-slate-300">
            {deItems === 1 ? "Una cifra de un ítem falta o no tiene soporte." : `${deItems} cifras de los ítems faltan o no tienen soporte.`} Están marcadas en la tabla.
          </span>
        </li>
      )}
    </ul>
  );
}

const TH = "px-3 py-2 text-left font-medium";
const TD = "px-3 py-1.5 align-top";

/** Los componentes con sus ítems. Cantidad y valor unitario se editan en la tabla. */
function TablaComponentes({
  proyectoId,
  calculado,
  alertas,
}: {
  proyectoId: string;
  calculado: PresupuestoCalculado;
  alertas: AlertaPresupuesto[];
}) {
  const conAlerta = new Set(alertas.filter((a) => a.partidaId).map((a) => `${a.partidaId}:${a.codigo}`));
  if (calculado.componentes.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">Hugo no propuso componentes.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
          <tr>
            <th className={TH}>Ítem</th>
            <th className={TH}>Unidad</th>
            <th className={cn(TH, "text-right")}>Cantidad</th>
            <th className={cn(TH, "text-right")}>Valor unitario</th>
            <th className={cn(TH, "text-right")}>IVA o AIU</th>
            <th className={cn(TH, "text-right")}>Total</th>
            <th className="w-10">
              <span className="sr-only">Quitar</span>
            </th>
          </tr>
        </thead>
        {calculado.componentes.map((c) => (
          <tbody key={c.id} className="border-b border-slate-200 last:border-b-0 dark:border-white/10">
            <tr className="bg-slate-50/60 dark:bg-white/[0.03]">
              <th colSpan={5} className="px-3 py-2 text-left font-semibold">
                {c.nombre}
              </th>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{pesos(c.subtotal)}</td>
              <td />
            </tr>
            {c.partidas.map((p) => (
              <tr key={p.id} className="border-t border-slate-100 dark:border-white/5">
                <td className={TD}>
                  <span className="text-slate-800 dark:text-slate-200">{p.concepto}</span>
                  {p.cantidadEstimada && p.cantidad !== null && (
                    <span className="ml-2 text-[11px] text-amber-700 dark:text-amber-300">cantidad estimada</span>
                  )}
                  {!!p.cotizaciones?.length && <OtrasCotizaciones proyectoId={proyectoId} partidaId={p.id} proveedor={p.proveedor} cotizaciones={p.cotizaciones} />}
                </td>
                <td className={cn(TD, "text-slate-500 dark:text-slate-400")}>{p.unidad}</td>
                <td className={cn(TD, "text-right")}>
                  <CeldaCifra
                    proyectoId={proyectoId}
                    destino={{ campo: "partida_cantidad", partidaId: p.id }}
                    valor={p.cantidad}
                    formato="numero"
                    fuente={p.fuenteCantidad}
                    etiqueta={`Cantidad de ${p.concepto}`}
                    falta={conAlerta.has(`${p.id}:sin_cantidad`)}
                  />
                  {p.cantidadDesplazada && <RecuperarCantidad proyectoId={proyectoId} partidaId={p.id} concepto={p.concepto} desplazada={p.cantidadDesplazada} />}
                </td>
                <td className={cn(TD, "text-right")}>
                  <CeldaCifra
                    proyectoId={proyectoId}
                    destino={{ campo: "partida_precio", partidaId: p.id }}
                    valor={p.valorUnitario}
                    fuente={p.fuentePrecio}
                    etiqueta={`Valor unitario de ${p.concepto}`}
                    falta={conAlerta.has(`${p.id}:sin_precio`)}
                  />
                </td>
                <td className={cn(TD, "text-right")}>
                  <CeldaIva proyectoId={proyectoId} partidaId={p.id} concepto={p.concepto} aplicaIva={p.aplicaIva} llevaAiu={!!p.llevaAiu} iva={p.iva} />
                </td>
                <td className={cn(TD, "text-right font-medium tabular-nums")}>{pesos(p.total)}</td>
                <td className={cn(TD, "text-right")}>
                  <QuitarPartida proyectoId={proyectoId} partidaId={p.id} concepto={p.concepto} />
                </td>
              </tr>
            ))}
            <tr className="border-t border-slate-100 dark:border-white/5">
              <td colSpan={7} className="px-3 py-2">
                <AgregarPartida proyectoId={proyectoId} componenteId={c.id} />
              </td>
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  );
}

const PARTES_AIU = [
  ["administracion", "Administración"],
  ["imprevistos", "Imprevistos"],
  ["utilidad", "Utilidad"],
] as const;

/** El AIU de la obra: los tres porcentajes se editan y el código pone el IVA de la utilidad. */
function TablaAiu({ proyectoId, aiu, calculado }: { proyectoId: string; aiu: AiuPresupuesto | null | undefined; calculado: AiuCalculado }) {
  const nombreFila = cn(TD, "text-left font-normal text-slate-700 dark:text-slate-300");
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-3 py-2 dark:border-white/10">
        <h4 className="text-sm font-semibold">AIU de la obra</h4>
        <span className="text-sm font-semibold tabular-nums">{pesos(calculado.total)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <tbody>
            {PARTES_AIU.map(([parte, nombre]) => (
              <tr key={parte} className="border-t border-slate-100 first:border-t-0 dark:border-white/5">
                <th className={nombreFila}>{nombre}</th>
                <td className={cn(TD, "text-right")}>
                  <CeldaCifra
                    proyectoId={proyectoId}
                    destino={{ campo: `aiu_${parte}` }}
                    valor={aiu?.[parte] ?? null}
                    formato="porcentaje"
                    fuente={aiu?.fuente ?? null}
                    etiqueta={`${nombre} del AIU`}
                    falta
                  />
                </td>
                <td className={cn(TD, "w-40 text-right tabular-nums")}>{pesos(calculado[parte])}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-100 dark:border-white/5">
              <th className={nombreFila}>IVA sobre la utilidad</th>
              <td className="py-1.5 pr-4 text-right align-top tabular-nums">{porcentaje(TARIFA_IVA)}</td>
              <td className={cn(TD, "w-40 text-right tabular-nums")}>{pesos(calculado.iva)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
        Se calcula sobre {pesos(calculado.base)} de los ítems marcados como obra con AIU. Hace parte de los costos directos.
      </p>
    </div>
  );
}

/** Gerencia o interventoría con su equipo de trabajo. */
function TablaEquipo({
  proyectoId,
  tipo,
  equipo,
  calculado,
}: {
  proyectoId: string;
  tipo: "gerencia" | "interventoria";
  equipo: EquipoCosteado;
  calculado: EquipoCalculado;
}) {
  const nombre = tipo === "gerencia" ? "Gerencia" : "Interventoría";
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 px-3 py-2 dark:border-white/10">
        <h4 className="text-sm font-semibold">{nombre}</h4>
        <span className="text-sm font-semibold tabular-nums">{pesos(calculado.total)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-xs text-slate-500 dark:text-slate-400">
            <tr>
              <th className={TH}>Cargo</th>
              <th className={cn(TH, "text-right")}>Dedicación</th>
              <th className={cn(TH, "text-right")}>Valor mensual</th>
              <th className={cn(TH, "text-right")}>Meses</th>
              <th className={cn(TH, "text-right")}>Costo</th>
            </tr>
          </thead>
          <tbody>
            {equipo.integrantes.map((i, n) => (
              <tr key={i.id} className="border-t border-slate-100 dark:border-white/5">
                <td className={TD}>
                  <span className="text-slate-800 dark:text-slate-200">{i.rol}</span>
                  {i.perfil && <span className="block text-[11px] text-slate-500 dark:text-slate-400">{i.perfil}</span>}
                </td>
                <td className={cn(TD, "text-right tabular-nums")}>{porcentaje(i.dedicacion)}</td>
                <td className={cn(TD, "text-right")}>
                  <CeldaCifra
                    proyectoId={proyectoId}
                    destino={{ campo: "integrante_valor", equipo: tipo, integranteId: i.id }}
                    valor={i.valorMensual}
                    fuente={i.fuente}
                    etiqueta={`Valor mensual de ${i.rol}`}
                    falta
                  />
                </td>
                <td className={cn(TD, "text-right")}>
                  <CeldaCifra
                    proyectoId={proyectoId}
                    destino={{ campo: "integrante_meses", equipo: tipo, integranteId: i.id }}
                    valor={i.meses}
                    formato="numero"
                    fuente={i.fuente}
                    etiqueta={`Meses de ${i.rol}`}
                    falta
                  />
                </td>
                <td className={cn(TD, "text-right tabular-nums")}>{pesos(calculado.integrantes[n] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12.5rem),1fr))] gap-x-6 gap-y-2 border-t border-slate-200 px-3 py-3 text-sm dark:border-white/10">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">Factor multiplicador</dt>
          <dd>
            <CeldaCifra
              proyectoId={proyectoId}
              destino={{ campo: "equipo_factor", equipo: tipo }}
              valor={equipo.factorMultiplicador}
              formato="numero"
              fuente={equipo.fuente}
              etiqueta={`Factor multiplicador de ${nombre}`}
              falta
            />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">Administración</dt>
          <dd>
            <CeldaCifra
              proyectoId={proyectoId}
              destino={{ campo: "equipo_administracion", equipo: tipo }}
              valor={equipo.porcentajeAdministracion}
              formato="porcentaje"
              fuente={equipo.fuente}
              etiqueta={`Administración de ${nombre}`}
            />
          </dd>
        </div>
        {tipo === "interventoria" && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Utilidad</dt>
            <dd>
              <CeldaCifra
                proyectoId={proyectoId}
                destino={{ campo: "equipo_utilidad", equipo: tipo }}
                valor={equipo.porcentajeUtilidad}
                formato="porcentaje"
                fuente={equipo.fuente}
                etiqueta={`Utilidad de ${nombre}`}
              />
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** Pólizas, encargo fiduciario, contingente y gastos financieros. */
function OtrosCostos({ proyectoId, presupuesto, calculado }: { proyectoId: string; presupuesto: Presupuesto; calculado: PresupuestoCalculado }) {
  const fila = (etiqueta: string, contenido: ReactNode, total: number) => (
    <tr className="border-t border-slate-100 first:border-t-0 dark:border-white/5">
      <th className={cn(TD, "text-left font-normal text-slate-700 dark:text-slate-300")}>{etiqueta}</th>
      <td className={cn(TD, "text-right")}>{contenido}</td>
      <td className={cn(TD, "w-40 text-right font-medium tabular-nums")}>{pesos(total)}</td>
    </tr>
  );
  const fiducia = presupuesto.encargoFiduciario;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
      <table className="w-full min-w-[560px] text-sm">
        <tbody>
          {presupuesto.polizas &&
            fila(
              "Pólizas, más IVA",
              <CeldaCifra proyectoId={proyectoId} destino={{ campo: "polizas" }} valor={presupuesto.polizas.valor} fuente={presupuesto.polizas.fuente} etiqueta="Valor de las pólizas" falta />,
              calculado.polizas.total,
            )}
          {fiducia &&
            fila(
              "Encargo fiduciario",
              <span className="inline-flex flex-wrap items-center justify-end gap-x-2">
                <CeldaCifra proyectoId={proyectoId} destino={{ campo: "fiducia_valor" }} valor={fiducia.valorMensual} fuente={fiducia.fuente} etiqueta="Valor mensual de la fiducia" falta />
                <span className="text-xs text-slate-500 dark:text-slate-400">al mes por</span>
                <CeldaCifra proyectoId={proyectoId} destino={{ campo: "fiducia_meses" }} valor={fiducia.meses} formato="numero" fuente={fiducia.fuente} etiqueta="Meses de la fiducia" falta />
                <span className="text-xs text-slate-500 dark:text-slate-400">meses</span>
              </span>,
              calculado.encargoFiduciario,
            )}
          {fila(
            "Rubro contingente sobre los costos directos",
            <CeldaCifra
              proyectoId={proyectoId}
              destino={{ campo: "contingente" }}
              valor={presupuesto.porcentajeContingente}
              formato="porcentaje"
              fuente={presupuesto.fuenteContingente}
              etiqueta="Porcentaje del rubro contingente"
            />,
            calculado.contingente,
          )}
          {fila(`Gastos financieros (${porcentaje(TARIFA_GMF)} del subtotal)`, null, calculado.gmf)}
          <tr className="border-t border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5">
            <th className={cn(TD, "py-2 text-left font-semibold")} colSpan={2}>
              Total del proyecto
            </th>
            <td className={cn(TD, "py-2 text-right font-semibold tabular-nums")}>{pesos(calculado.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Vacio({ proyectoId }: { proyectoId: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600 dark:border-white/15 dark:bg-[#121824] dark:text-slate-300">
      <div className="flex items-start gap-3">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
        <p>
          Hugo arma el presupuesto y el cronograma con el expediente y la ficha. Lo que traen los documentos manda, y los precios que falten los
          busca en internet con su fuente.
        </p>
      </div>
      <BotonArmarPresupuesto proyectoId={proyectoId} rearmar={false} />
    </div>
  );
}

/** El paso de presupuesto y cronograma de Estructuración. */
export function PanelPresupuesto({ proyecto, vista }: { proyecto: Proyecto; vista: VistaPresupuesto }) {
  const { fila, costoEstimado, alcance } = vista;
  const armando = fila?.estado === "armando";
  const presupuesto = fila?.presupuesto ?? null;

  if (!presupuesto && !armando && fila?.estado !== "fallido") return <Vacio proyectoId={proyecto.id} />;

  const aviso = armando ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-200">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
        <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />
        <span>
          Hugo está leyendo el expediente, buscando precios y armando el cronograma. Puede tardar unos minutos.
          {presupuesto && " Mientras tanto puedes seguir corrigiendo el anterior."}
        </span>
      </p>
      <BotonDetener detener={detenerArmado.bind(null, proyecto.id)} />
    </div>
  ) : fila?.estado === "fallido" && fila.error === DETENIDO_POR_EL_EQUIPO ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 dark:border-white/10 dark:bg-[#121824] dark:text-slate-300">
      <p className="flex items-start gap-2">
        <Info size={16} className="mt-0.5 shrink-0" />
        El equipo detuvo a Hugo antes de terminar.{presupuesto && " Lo que había antes sigue igual."}
      </p>
      <BotonArmarPresupuesto proyectoId={proyecto.id} rearmar={!!presupuesto} />
    </div>
  ) : fila?.estado === "fallido" ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
      <p className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        Hugo no pudo armar el presupuesto.{presupuesto && " Lo que había antes sigue igual."}
      </p>
      <BotonArmarPresupuesto proyectoId={proyecto.id} rearmar />
    </div>
  ) : null;

  if (!presupuesto) return aviso;

  const cronograma = fila?.cronograma ?? { actividades: [] };
  const calculado = calcularPresupuesto(presupuesto);
  const alertas = proyecto.opcion && proyecto.fase
    ? alertasPresupuesto({ presupuesto, cronograma, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia, costoEstimado, alcance })
    : [];
  const transversales = calculado.subtotalTransversales;
  const meses = resumenCronograma(cronograma).proyecto?.meses ?? null;

  return (
    <div className="space-y-8">
      {aviso}
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* Las columnas dependen del ancho del escritorio, no de la ventana: las cifras largas no caben en menos. */}
        <div className="grid flex-1 basis-80 grid-cols-[repeat(auto-fit,minmax(min(100%,11.5rem),1fr))] gap-3">
          <Cifra etiqueta="Total" valor={pesos(calculado.total)} detalle={costoEstimado ? `Ideación estimó ${costoEstimado}` : undefined} />
          <Cifra etiqueta="Costos directos" valor={pesos(calculado.costosDirectos)} />
          <Cifra etiqueta="Costos transversales" valor={pesos(transversales)} />
          <Cifra etiqueta="Duración" valor={meses ? `${meses} ${meses === 1 ? "mes" : "meses"}` : "Sin cronograma"} />
        </div>
        {!armando && fila?.estado !== "fallido" && <BotonArmarPresupuesto proyectoId={proyecto.id} rearmar />}
      </div>
      <DescargasPresupuesto
        proyectoId={proyecto.id}
        conCronograma={cronograma.actividades.length > 0}
        conRiesgos={!!presupuesto.riesgos}
        bloqueoCertificado={motivoPorEstimados(presupuesto, "generar el certificado de precios")}
      />

      <Seccion icono={<AlertTriangle size={15} className="text-amber-600 dark:text-amber-400" />} titulo="Alertas">
        <Alertas alertas={alertas} />
      </Seccion>

      {(fila?.observaciones.length ?? 0) > 0 && (
        <Seccion icono={<Info size={15} className="text-blue-600 dark:text-blue-400" />} titulo="Lo que Hugo le deja al equipo">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
            {fila!.observaciones.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
          {(fila?.documentosOmitidos.length ?? 0) > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">No cupieron en la lectura: {fila!.documentosOmitidos.join(", ")}.</p>
          )}
        </Seccion>
      )}

      <Seccion icono={<Table2 size={15} className="text-slate-500" />} titulo="Presupuesto" extra={<LeyendaOrigen />}>
        <TablaComponentes proyectoId={proyecto.id} calculado={calculado} alertas={alertas} />
        {calculado.aiu && <TablaAiu proyectoId={proyecto.id} aiu={presupuesto.aiu} calculado={calculado.aiu} />}
        {presupuesto.gerencia && calculado.gerencia && (
          <TablaEquipo proyectoId={proyecto.id} tipo="gerencia" equipo={presupuesto.gerencia} calculado={calculado.gerencia} />
        )}
        {presupuesto.interventoria && calculado.interventoria && (
          <TablaEquipo proyectoId={proyecto.id} tipo="interventoria" equipo={presupuesto.interventoria} calculado={calculado.interventoria} />
        )}
        <OtrosCostos proyectoId={proyecto.id} presupuesto={presupuesto} calculado={calculado} />
        <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <OrigenCifra fuente={{ origen: "equipo", referencia: null, fecha: null }} />
          Haz clic en una cifra para corregirla, o elige si el ítem lleva IVA o AIU. Lo que cambies, agregues o quites queda como del equipo y Hugo lo respeta al volver a armar.
        </p>
        {cifrasEstimadas(presupuesto).length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
            <OrigenCifra fuente={{ origen: "estimado", referencia: null, fecha: null }} />
            Las cifras en ámbar son estimados que le pediste a Hugo. Para confirmar una, haz clic y pulsa Enter, o escribe la cifra real.
          </p>
        )}
      </Seccion>

      {presupuesto.riesgos && (
        <Seccion icono={<ShieldAlert size={15} className="text-slate-500" />} titulo="Riesgos que sustentan el contingente">
          <MatrizRiesgos presupuesto={presupuesto} />
        </Seccion>
      )}

      <Seccion icono={<CalendarRange size={15} className="text-slate-500" />} titulo="Cronograma">
        <CronogramaProyecto cronograma={cronograma} />
      </Seccion>
    </div>
  );
}
