import { use, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { resolverEvidencia } from "../actions";
import { valorTexto } from "../domain/operaciones";
import { claveDato } from "../domain/evidencia";
import type { VistaModelo } from "../server/obtener-vista-modelo";
import { ContextoEdicion } from "./edicion-modelo";

export function PendientesModelo({ vista }: { vista: VistaModelo }) {
  const { proyectoId, editable, correr } = use(ContextoEdicion);
  const [ocupado, iniciar] = useTransition();
  const version = vista.fila?.version;
  if (!version || !vista.pendientes.length) return null;
  const enlace = "cursor-pointer text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300";
  return (
    <details open className="group rounded-2xl border border-amber-500/30 p-5 text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
        <span>Cifras por revisar ({vista.pendientes.length})</span>
        <ChevronDown size={15} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {vista.pendientes.map(({ ruta, nombre, motivo, actual, valor, cita, propuestas }) => {
        const decidir = (propuesta: typeof propuestas[number] | null, descartar = false) =>
          iniciar(async () => { await correr(() => resolverEvidencia({ proyectoId, version, ruta, propuesta, descartar })); });
        return (
          <div key={claveDato(ruta)} className="mt-3 space-y-2 border-t border-slate-400/20 pt-3">
            <p><strong>{motivo ?? "Evidencia nueva"}</strong> para {nombre}{actual !== null && `, valor actual ${valorTexto(valor)}`}</p>
            {motivo === "Respaldo por revisar" && cita && (
              <p className="text-xs">Cita anterior de {cita.documento}: {cita.fragmento}</p>
            )}
            {propuestas.map((s, i) => (
              <div key={i} className="space-y-1 rounded-lg bg-slate-500/5 p-3">
                <p>{s.contradice ? "Posible contradicción" : "Sugerencia"}: {s.cantidad} {ruta.dato === "magnitud" && `${s.unidad} en ${s.anio}`}</p>
                <p className="text-xs">{s.documento}{s.pagina && `, pág. ${s.pagina}`}</p>
                <blockquote className="break-words">{s.fragmento}</blockquote>
                {editable && <button type="button" className={enlace} disabled={ocupado} onClick={() => decidir(s)}>
                  {s.contradice ? "Reemplazar la cifra con esta fuente" : "Usar esta fuente"}
                </button>}
                {editable && <button type="button" className={enlace + " ml-4"} disabled={ocupado} onClick={() => decidir(s, true)}>Descartar sugerencia</button>}
              </div>
            ))}
            {editable && actual !== null && motivo && (
              <button type="button" className={enlace} disabled={ocupado} onClick={() => decidir(null)}>Confirmar el valor actual sin cita</button>
            )}
          </div>
        );
      })}
    </details>
  );
}
