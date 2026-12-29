import { CircleAlert } from "lucide-react";
import type { CambioAlcance } from "@/db/schema";
import { AvisoAgente } from "@/components/hugo/agente-hugo";
import { formatoFechaCorta } from "@/lib/formato";
import type { AlcanceProyecto } from "../data/obtener-alcance";
import { conteoDe, municipiosSinSedes, porMunicipio, resumenDiferencia, sigueVigente, totalesPorComponente } from "../domain/alcance";
import type { Atrasado } from "../domain/atrasados";
import { AtrasadosAlcance } from "./atrasados-alcance";
import { DetalleDiferencia } from "./detalle-diferencia";
import { ResolverCambio } from "./resolver-cambio";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";
const TITULO = "text-sm font-semibold text-slate-900 dark:text-slate-100";
const TENUE = "text-xs text-slate-500 dark:text-slate-400";
const cifra = (n: number) => n.toLocaleString("es-CO");

const ORIGEN: Record<CambioAlcance["origen"], string> = { hugo: "Lo propuso Hugo en un chat", claude: "Lo propuso el equipo desde Claude" };

/** Lo que cubre el proyecto, los cambios por confirmar y las decisiones que lo dejaron así. */
export function PanelAlcance({ proyectoId, alcance, cambios, atrasados }: { proyectoId: string; alcance: AlcanceProyecto; cambios: CambioAlcance[]; atrasados: Atrasado[] }) {
  const pendientes = cambios.filter((c) => c.estado === "pendiente");
  const decisiones = cambios.filter((c) => c.estado === "confirmado");
  return (
    <div className="space-y-4">
      {pendientes.map((c) => (
        <CambioPendiente key={c.id} proyectoId={proyectoId} cambio={c} vigente={sigueVigente(c, alcance)} />
      ))}
      {atrasados.length > 0 && (
        <div className={`${TARJETA} space-y-2`}>
          <h3 className={TITULO}>Hecho con el alcance anterior</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            El alcance cambió el {formatoFechaCorta(atrasados[0].cambioEn)} y esto es de antes, así que puede traer cifras viejas. Rehazlo en su carpeta o márcalo como revisado si sigue bien.
          </p>
          <AtrasadosAlcance proyectoId={proyectoId} atrasados={atrasados} />
        </div>
      )}
      {alcance.activos.length > 0 ? <Vigente alcance={alcance} /> : pendientes.length === 0 && <SinDefinir />}
      {decisiones.length > 0 && (
        <div className={`${TARJETA} space-y-3`}>
          <h3 className={TITULO}>Decisiones del equipo</h3>
          <ul className="space-y-3">
            {decisiones.map((c) => (
              <li key={c.id} className="space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
                <p>{c.motivo}</p>
                <p className={TENUE}>{resumenDiferencia(c.diferencia)}</p>
                <p className={`${TENUE} flex flex-wrap gap-x-3`}>
                  {c.resueltoEn && <span>{formatoFechaCorta(c.resueltoEn)}</span>}
                  <span>Confirmó {c.resueltoPorNombre}</span>
                  <span>Fuente: {c.fuente}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SinDefinir() {
  return (
    <div className={`${TARJETA} space-y-2 text-sm text-slate-600 dark:text-slate-300`}>
      <p>El equipo todavía no ha definido el alcance. Mientras tanto, Hugo se guía por la ficha y los documentos, que pueden traer sedes que ya no van.</p>
      <p>Sube el listado de sedes al expediente y pídele a Hugo: «define el alcance del proyecto con este Excel». Aquí verás qué entra y lo confirmas.</p>
    </div>
  );
}

function CambioPendiente({ proyectoId, cambio, vigente }: { proyectoId: string; cambio: CambioAlcance; vigente: boolean }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <div className="flex items-start gap-2.5">
        <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
        <div className="min-w-0 space-y-1">
          <h3 className={TITULO}>Cambio por confirmar</h3>
          <p className="text-sm text-slate-700 dark:text-slate-300">{cambio.motivo}</p>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{resumenDiferencia(cambio.diferencia)}</p>
          <p className={`${TENUE} flex flex-wrap gap-x-3`}>
            <span>{ORIGEN[cambio.origen]}</span>
            <span>{formatoFechaCorta(cambio.createdAt)}</span>
            <span>Fuente: {cambio.fuente}</span>
          </p>
        </div>
      </div>
      {!vigente && <AvisoAgente tono="alerta">El alcance cambió después de esta propuesta. Descártala y pídele a Hugo que la haga de nuevo.</AvisoAgente>}
      {cambio.avisos.map((a) => (
        <AvisoAgente key={a} tono="alerta">
          {a}
        </AvisoAgente>
      ))}
      <DetalleDiferencia diferencia={cambio.diferencia} />
      <ResolverCambio proyectoId={proyectoId} cambioId={cambio.id} vigente={vigente} />
    </div>
  );
}

function Conteo({ titulo, filas }: { titulo: string; filas: { valor: string; activos: number }[] }) {
  return (
    <div>
      <p className={TENUE}>{titulo}</p>
      <ul className="mt-1 space-y-0.5 text-sm text-slate-700 dark:text-slate-300">
        {filas.map((f) => (
          <li key={f.valor} className="flex justify-between gap-x-3">
            <span>{f.valor}</span>
            <span className="tabular-nums">{cifra(f.activos)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Vigente({ alcance: { activos, proyecto } }: { alcance: AlcanceProyecto }) {
  const vacios = municipiosSinSedes(proyecto.municipios, activos);
  const municipios = porMunicipio(activos);
  return (
    <div className={`${TARJETA} space-y-4`}>
      <h3 className={TITULO}>
        {cifra(activos.length)} sedes o activos en {cifra(municipios.length)} {municipios.length === 1 ? "municipio" : "municipios"}
      </h3>
      <p className="text-sm text-slate-600 dark:text-slate-300">Los certificados salen solo con estas sedes y cantidades. Si el proyecto entrega algo más, pídele a Hugo que lo agregue con su listado.</p>
      {vacios.length > 0 && <AvisoAgente tono="alerta">La ficha tiene municipios sin sedes en el alcance: {vacios.join(", ")}. Si ya no van, pídele a Hugo que los saque.</AvisoAgente>}
      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <p className={TENUE}>Qué recibe</p>
          <ul className="mt-1 space-y-1 text-sm text-slate-700 dark:text-slate-300">
            {totalesPorComponente(activos).map((t) => (
              <li key={t.nombre}>
                <span className="font-medium">{t.nombre}</span>: {t.cantidad > 0 && `${cifra(t.cantidad)} en `}
                {cifra(t.activos)} {t.activos === 1 ? "sede" : "sedes"}
                {t.porConfirmar > 0 && <span className={`${TENUE} block`}>{cifra(t.porConfirmar)} por confirmar</span>}
              </li>
            ))}
          </ul>
        </div>
        {activos.some((a) => a.concepto) && <Conteo titulo="Concepto" filas={conteoDe(activos, "concepto")} />}
        {activos.some((a) => a.soporte) && <Conteo titulo="Soporte del daño" filas={conteoDe(activos, "soporte")} />}
      </div>
      <div className="space-y-2">
        {municipios.map((m) => (
          <details key={m.municipio} className="rounded-xl border border-slate-200 dark:border-white/10">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              {m.municipio}, {cifra(m.activos.length)}
            </summary>
            <div className="overflow-x-auto border-t border-slate-200 dark:border-white/10">
              <table className="w-full text-left text-sm text-slate-700 dark:text-slate-300">
                <thead className={TENUE}>
                  <tr>
                    {["Sede", "Código", "Recibe", "Concepto", "Soporte"].map((t) => (
                      <th key={t} className="px-3 py-1.5 font-medium">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {m.activos.map((a) => (
                    <tr key={a.codigo} className="border-t border-slate-100 align-top dark:border-white/5">
                      <td className="px-3 py-1.5">
                        {a.nombre}
                        {a.grupo && <span className={`${TENUE} block`}>{a.grupo}</span>}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">{a.codigo}</td>
                      <td className="px-3 py-1.5">{a.componentes.map((c) => (c.cantidad === null ? c.nombre : `${c.nombre}: ${cifra(c.cantidad)}`)).join(", ") || "Sin dato"}</td>
                      <td className="px-3 py-1.5">{a.concepto ?? "Sin dato"}</td>
                      <td className="px-3 py-1.5">{a.soporte ?? "Sin dato"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
