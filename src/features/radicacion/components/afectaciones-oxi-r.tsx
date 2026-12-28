"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import type { CitaRespaldo, SitioMga } from "@/db/schema/modelos-mga";
import { EVENTO_OXI_R } from "@/features/mga/domain/evento-oxi-r";
import { municipiosSustentados } from "@/features/mga/domain/evidencia";
import type { VistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { acreditarAfectacion, distribuirPartida, sustentarTerritorio } from "../actions";
import { coberturaOxiR, sitiosDeComponente } from "../domain/cobertura-oxi-r";

const campo = "mt-1 w-full rounded-lg border border-slate-400/40 bg-transparent p-2";
const boton = "cursor-pointer rounded-lg bg-blue-700 px-3 py-2 font-medium text-white disabled:opacity-50";
const etiquetas = {
  estadoPrevio: "Estado previo", dano: "Daño identificado",
  registro: "Registro o certificación que acredita el daño", intervencion: "Intervención propuesta", relacion: "Relación con el daño",
};
type Props = { vista: VistaModelo; editable: boolean };

function useGuardado() {
  const [error, mostrar] = useState("");
  const [pendiente, iniciar] = useTransition();
  function guardar(accion: () => Promise<{ error: string } | null>) {
    mostrar("");
    iniciar(async () => {
      try {
        mostrar((await accion())?.error ?? "");
      } catch {
        mostrar("No se pudo guardar. Revisa la conexión e intenta de nuevo.");
      }
    });
  }
  return { guardar, pendiente, aviso: error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p> };
}

const citasDe = (datos: FormData) =>
  datos.getAll("versionId").map((id, i) => ({ versionId: String(id), fragmento: String(datos.getAll("fragmento")[i]) }));

/** El documento y la cita literal de cada evidencia, con las que ya estaban. */
function CamposCitas({ citas, cuantas, vista, etiqueta }: { citas: CitaRespaldo[]; cuantas: number; vista: VistaModelo; etiqueta: string }) {
  return Array.from({ length: cuantas }, (_, i) => {
    const cita = citas[i];
    const actual = vista.soportes.some(d => d.versionId === cita?.versionId);
    return (
      <div key={i} className="space-y-2 md:col-span-2">
        {cita && <p className="text-xs">{cita.documento}{cita.pagina && `, pág. ${cita.pagina}`}{!actual && ". Esta versión ya no está vigente."}</p>}
        <label className="block">Documento del expediente
          <select required name="versionId" defaultValue={actual ? cita?.versionId : ""} className={campo}>
            <option value="">Selecciona el soporte</option>
            {vista.soportes.map(d => <option key={d.versionId} value={d.versionId}>{d.documento}</option>)}
          </select>
        </label>
        <label className="block">{etiqueta}
          <textarea required minLength={15} maxLength={800} name="fragmento" defaultValue={cita?.fragmento} className={campo} />
        </label>
      </div>
    );
  });
}

/** Las citas del reporte de la UNGRD o de la certificación que nombran los municipios del proyecto. */
function Territorio({ vista, editable }: Props) {
  const { guardar, pendiente, aviso } = useGuardado();
  const soporte = vista.fila?.modelo.soporteTerritorio;
  const [cuantas, cambiar] = useState(soporte?.evidencias.length ?? 1);
  if (!vista.fila) return null;
  const { proyectoId, version, modelo } = vista.fila;
  if (!vista.municipios.length) return <p>Elige los municipios en la ficha del proyecto para adjuntar su soporte.</p>;
  const sustentados = municipiosSustentados(modelo, vista.soportes, vista.municipios);
  const faltan = vista.municipios.filter(m => !sustentados.includes(m));
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const citas = citasDe(new FormData(e.currentTarget));
    guardar(() => sustentarTerritorio({ proyectoId, version, citas }));
  }
  return (
    <details className="group border-t border-slate-400/20 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span>{faltan.length ? `Falta el soporte de ${faltan.join(", ")}` : "Todos los municipios tienen soporte"}</span>
        <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <form onSubmit={enviar} className="mt-3 space-y-3">
        <fieldset disabled={!editable || pendiente} className="grid gap-3 md:grid-cols-2">
          <CamposCitas citas={soporte?.evidencias ?? []} cuantas={cuantas} vista={vista} etiqueta="Cita literal que nombra el municipio" />
          {editable && <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <button className={boton}>Guardar soporte</button>
            {cuantas < 30 && <button type="button" onClick={() => cambiar(cuantas + 1)}>Añadir cita</button>}
            {cuantas > 1 && <button type="button" onClick={() => cambiar(cuantas - 1)}>Quitar última cita</button>}
            {soporte && <button type="button" onClick={() => {
              if (window.confirm("¿Retirar el soporte del territorio y sus citas?")) guardar(() => sustentarTerritorio({ proyectoId, version, citas: null }));
            }}>Retirar soporte</button>}
          </div>}
        </fieldset>
        {aviso}
      </form>
    </details>
  );
}

function Registro({ vista, sitio, editable, vigente }: Props & { sitio: SitioMga; vigente: boolean }) {
  const { guardar, pendiente, aviso } = useGuardado();
  const a = sitio.afectacion;
  const [cuantas, cambiar] = useState(a?.evidencias.length ?? 1);
  if (!vista.fila) return null;
  const { proyectoId, version } = vista.fila;
  const base = { proyectoId, version, sitioId: sitio.id };
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const valores = Object.fromEntries(Object.keys(etiquetas).map(k => [k, String(datos.get(k))])) as Record<keyof typeof etiquetas, string>;
    guardar(() => acreditarAfectacion({ ...base, afectacion: { ...valores, citas: citasDe(datos) } }));
  }
  return (
    <details className="group border-t border-slate-400/20 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span>{sitio.nombre} ({sitio.municipio}). {vigente ? "Acreditada" : a ? "Revisar evidencia" : "Sin acreditar"}</span>
        <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <form onSubmit={enviar} className="mt-3 space-y-3">
        <fieldset disabled={!editable || pendiente} className="grid gap-3 md:grid-cols-2">
          <p className="md:col-span-2">
            Evento: {EVENTO_OXI_R}.
            {a && a.evento !== EVENTO_OXI_R && ` Esta acreditación se registró con otro evento (${a.evento}). Comprueba que el daño sea del sismo y guárdala de nuevo.`}
          </p>
          {Object.entries(etiquetas).map(([k, titulo]) => (
            <label key={k}>{titulo}<textarea name={k} required maxLength={2000} defaultValue={a?.[k as keyof typeof etiquetas]} className={campo} /></label>
          ))}
          <CamposCitas citas={a?.evidencias ?? []} cuantas={cuantas} vista={vista} etiqueta="Cita literal que respalda el daño" />
          {editable && <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <button className={boton}>Guardar acreditación</button>
            {cuantas < 8 && <button type="button" onClick={() => cambiar(cuantas + 1)}>Añadir evidencia</button>}
            {cuantas > 1 && <button type="button" onClick={() => cambiar(cuantas - 1)}>Quitar última cita</button>}
            {a && <button type="button" onClick={() => {
              if (window.confirm("¿Retirar la acreditación y sus evidencias de este sitio?")) guardar(() => acreditarAfectacion({ ...base, afectacion: null }));
            }}>Retirar acreditación</button>}
          </div>}
        </fieldset>
        {aviso}
      </form>
    </details>
  );
}

type Partida = ReturnType<typeof coberturaOxiR>["partidas"][number];

function Reparto({ vista, editable, p }: Props & { p: Partida }) {
  const { guardar, pendiente, aviso } = useGuardado();
  if (!vista.fila) return null;
  const { proyectoId, version, modelo } = vista.fila;
  const ids = sitiosDeComponente(modelo, p.componenteId);
  const sitios = modelo.sitios.filter(s => ids.has(s.id));
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const distribucion = sitios.map(s => ({ sitioId: s.id, cantidad: Number(datos.get(s.id)) })).filter(f => f.cantidad > 0);
    guardar(() => distribuirPartida({ proyectoId, version, versionPresupuesto: vista.versionPresupuesto,
      componenteId: p.componenteId, partidaId: p.id, distribucion }));
  }
  return (
    <details className="group border-t border-slate-400/20 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span>
          {p.concepto}. {p.repartido} de {p.cantidad ?? "?"} {p.unidad}. {pesos(p.acreditado)} de {pesos(p.total)} acreditados.
          {!p.completa && <strong className="text-amber-700 dark:text-amber-300"> Revisar distribución</strong>}
        </span>
        <ChevronDown size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {!sitios.length ? <p>Asocia sitios al producto de este componente en la cadena de valor.</p> : (
        <form onSubmit={enviar} className="mt-3 space-y-2">
          <fieldset className="flex flex-wrap items-end gap-3" disabled={!editable || pendiente}>
            {sitios.map(s => (
              <label key={s.id}>{s.nombre} ({s.municipio})
                <input type="number" min="0" step="any" name={s.id} className={campo} defaultValue={p.distribucion?.find(d => d.sitioId === s.id)?.cantidad ?? ""} />
              </label>
            ))}
            {editable && <button className={boton}>Guardar distribución</button>}
          </fieldset>
          {aviso}
        </form>
      )}
    </details>
  );
}

export function AfectacionesOxiR({ vista, editable }: Props) {
  if (!vista.fila) return null;
  const { modelo } = vista.fila;
  const r = coberturaOxiR(modelo, vista.presupuesto, vista.soportes);
  return (
    <section className="mt-4 space-y-3 rounded-2xl border border-slate-400/30 p-5 text-sm">
      <h3 className="font-semibold">Municipios afectados por el sismo</h3>
      <p>Sube al expediente el reporte situacional de la UNGRD o, si la afectación no está ahí, la certificación del representante legal de la entidad territorial. Cita la parte que nombra cada municipio. Sin ese soporte el proyecto no se declara listo.</p>
      <Territorio key={JSON.stringify(modelo.soporteTerritorio ?? null)} vista={vista} editable={editable} />
      <h3 className="font-semibold">Afectaciones OXI-R</h3>
      <p>El equipo verifica que la certificación acredite el daño en cada sitio. El sistema comprueba la cita y la versión del soporte.</p>
      {modelo.sitios.map(s => <Registro key={s.id + JSON.stringify(s.afectacion)} sitio={s} vista={vista} editable={editable} vigente={r.acreditados.has(s.id)} />)}
      <h4 className="font-semibold">Distribución por sitio</h4>
      {r.directos > 0 && <div className="rounded-xl bg-slate-500/5 p-3">
        <p className="font-medium">{pesos(r.acreditado)} acreditados de {pesos(r.directos)} en costos directos ({porcentaje(r.acreditado / r.directos)})</p>
        <p>{pesos(r.directos - r.acreditado)} sin acreditar. Otros costos sin asignar a sitios: {pesos(r.otros)}.</p>
      </div>}
      {!r.partidas.length && <p>Arma el presupuesto para distribuir sus partidas.</p>}
      {r.partidas.map(p => <Reparto key={p.componenteId + p.id + JSON.stringify(p.distribucion)} p={p} vista={vista} editable={editable} />)}
    </section>
  );
}
