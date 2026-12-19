"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, CircleAlert, Clock, Loader2, Plus } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EmisorObservacion } from "@/db/schema";
import { formatoDiaCorto, formatoFechaCorta } from "@/lib/formato";
import { registrarObservacion, responderObservacion } from "../actions";
import { estadoObservacion, NOMBRE_EMISOR, textoPlazo, type EstadoObservacion } from "../domain/observaciones";

type Observacion = {
  id: string;
  emisor: EmisorObservacion;
  entidad: string | null;
  texto: string;
  recibidaEl: string;
  plazo: string | null;
  respuesta: string | null;
  respondidaEn: Date | null;
};

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";
const ETIQUETA = "block text-xs font-medium text-slate-700 dark:text-slate-300";

const TONO: Record<EstadoObservacion, string> = {
  respondida: "text-emerald-700 dark:text-emerald-300",
  abierta: "text-slate-500 dark:text-slate-400",
  por_vencer: "text-amber-700 dark:text-amber-300",
  vencida: "text-red-700 dark:text-red-300",
};

/** Un día civil `AAAA-MM-DD` como "29 dic". */
const dia = (fecha: string) => formatoDiaCorto(new Date(`${fecha}T00:00:00Z`));

/**
 * Las devoluciones de la ART o del ministerio con su plazo y la respuesta del
 * equipo. Responder toma una foto del modelo MGA. `editable` solo en un
 * proyecto radicado.
 */
export function ObservacionesRadicacion({
  proyectoId,
  observaciones,
  hoy,
  editable,
}: {
  proyectoId: string;
  observaciones: Observacion[];
  /** Fecha de hoy en Colombia, `AAAA-MM-DD`, calculada en el servidor. */
  hoy: string;
  editable: boolean;
}) {
  return (
    <div className={`${TARJETA} space-y-4`}>
      {observaciones.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">La ART y el ministerio no han dejado observaciones.</p>
      ) : (
        <ul className="space-y-4">
          {observaciones.map((o) => (
            <ItemObservacion key={o.id} proyectoId={proyectoId} observacion={o} hoy={hoy} editable={editable} />
          ))}
        </ul>
      )}
      {editable && <NuevaObservacion proyectoId={proyectoId} hoy={hoy} />}
    </div>
  );
}

function ItemObservacion({ proyectoId, observacion: o, hoy, editable }: { proyectoId: string; observacion: Observacion; hoy: string; editable: boolean }) {
  const estado = estadoObservacion(o, hoy);
  const plazo = textoPlazo(o, hoy);
  const Icono = estado === "respondida" ? CheckCircle2 : estado === "abierta" ? Clock : CircleAlert;
  return (
    <li className="flex items-start gap-2.5">
      <Icono size={16} className={`mt-0.5 shrink-0 ${TONO[estado]}`} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap gap-x-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-200">{o.entidad ?? NOMBRE_EMISOR[o.emisor]}</span>
          <span>Recibida el {dia(o.recibidaEl)}</span>
          {o.plazo && <span>Plazo {dia(o.plazo)}</span>}
          {plazo && <span className={`font-medium ${TONO[estado]}`}>{plazo}</span>}
        </p>
        <p className="whitespace-pre-line text-sm text-slate-800 dark:text-slate-200">{o.texto}</p>
        {o.respuesta ? (
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-white/5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Respuesta{o.respondidaEn ? ` del ${formatoFechaCorta(o.respondidaEn)}` : ""}
            </p>
            <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">{o.respuesta}</p>
          </div>
        ) : (
          editable && <Responder proyectoId={proyectoId} observacionId={o.id} />
        )}
      </div>
    </li>
  );
}

function Responder({ proyectoId, observacionId }: { proyectoId: string; observacionId: string }) {
  const [abierta, setAbierta] = useState(false);
  const [respuesta, setRespuesta] = useState("");
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!abierta) {
    return (
      <button type="button" onClick={() => setAbierta(true)} className={BOTON_AGENTE.secundario}>
        Registrar respuesta
      </button>
    );
  }
  const guardar = () =>
    iniciar(async () => {
      setError(null);
      const resultado = await responderObservacion({ proyectoId, observacionId, respuesta });
      if (resultado?.error) setError(resultado.error);
      else setAbierta(false);
    });
  return (
    <div className="space-y-2">
      <label htmlFor={`respuesta-${observacionId}`} className={ETIQUETA}>
        Lo que se respondió. Al guardarla queda una foto del modelo MGA con que se respondió.
      </label>
      <Textarea id={`respuesta-${observacionId}`} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} maxLength={8000} className="text-sm" />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAbierta(false)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
          Cancelar
        </button>
        <button type="button" onClick={guardar} disabled={pendiente || respuesta.trim().length < 10} className={BOTON_AGENTE.secundario}>
          {pendiente && <Loader2 size={12} className="animate-spin" />}
          Guardar respuesta
        </button>
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}

const EMISORES = (Object.keys(NOMBRE_EMISOR) as EmisorObservacion[]).map((e) => ({ value: e, label: NOMBRE_EMISOR[e] }));

function NuevaObservacion({ proyectoId, hoy }: { proyectoId: string; hoy: string }) {
  const [abierta, setAbierta] = useState(false);
  const [emisor, setEmisor] = useState<EmisorObservacion>("art");
  const [entidad, setEntidad] = useState("");
  const [texto, setTexto] = useState("");
  const [recibidaEl, setRecibidaEl] = useState(hoy);
  const [plazo, setPlazo] = useState("");
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!abierta) {
    return (
      <button type="button" onClick={() => setAbierta(true)} className={BOTON_AGENTE.secundario}>
        <Plus size={13} />
        Registrar observación
      </button>
    );
  }
  const guardar = () =>
    iniciar(async () => {
      setError(null);
      const resultado = await registrarObservacion({ proyectoId, emisor, entidad, texto, recibidaEl, plazo });
      if (resultado?.error) {
        setError(resultado.error);
        return;
      }
      setAbierta(false);
      setTexto("");
      setEntidad("");
      setPlazo("");
    });
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="observacion-emisor" className={ETIQUETA}>
            Quién la deja
          </label>
          <GlideSelect id="observacion-emisor" options={EMISORES} value={emisor} onChange={(v) => setEmisor(v as EmisorObservacion)} fullWidth />
        </div>
        <div className="space-y-1">
          <label htmlFor="observacion-entidad" className={ETIQUETA}>
            Entidad o dependencia (opcional)
          </label>
          <Input id="observacion-entidad" value={entidad} onChange={(e) => setEntidad(e.target.value)} placeholder="Ministerio de Educación" maxLength={200} />
        </div>
        <div className="space-y-1">
          <label htmlFor="observacion-recibida" className={ETIQUETA}>
            Recibida el
          </label>
          <Input id="observacion-recibida" type="date" value={recibidaEl} max={hoy} onChange={(e) => setRecibidaEl(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label htmlFor="observacion-plazo" className={ETIQUETA}>
            Plazo para responder (opcional)
          </label>
          <Input id="observacion-plazo" type="date" value={plazo} min={recibidaEl} onChange={(e) => setPlazo(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor="observacion-texto" className={ETIQUETA}>
          La observación como la dejaron
        </label>
        <Textarea id="observacion-texto" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={8000} className="min-h-28 text-sm" />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAbierta(false)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
          Cancelar
        </button>
        <button type="button" onClick={guardar} disabled={pendiente || texto.trim().length < 10} className={BOTON_AGENTE.secundario}>
          {pendiente && <Loader2 size={12} className="animate-spin" />}
          Guardar observación
        </button>
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
