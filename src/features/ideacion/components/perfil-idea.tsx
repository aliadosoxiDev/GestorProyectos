import type { ReactNode } from "react";
import { ExternalLink, FileText } from "lucide-react";
import type { PerfilIdea } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { nombreTipologia } from "@/features/proyectos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";

const formatoNumero = new Intl.NumberFormat("es-CO");

/** La URL la escribe el modelo: solo se enlaza si es http o https. */
const enlazable = (url: string | null): url is string => Boolean(url && /^https?:\/\//i.test(url));

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{titulo}</h4>
      <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{children}</div>
    </div>
  );
}

function Lista({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="text-slate-500 dark:text-slate-400">Sin datos.</p>;
  return (
    <ul className="list-disc space-y-1 pl-5 marker:text-slate-400">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** Un dato de la clasificación propuesta, o "Sin proponer" si Hugo no tuvo base. */
function Dato({ nombre, valor }: { nombre: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-xs text-slate-500 dark:text-slate-400">{nombre}</dt>
      <dd className={valor ? "font-medium" : "text-slate-400 dark:text-slate-500"}>{valor ?? "Sin proponer"}</dd>
    </div>
  );
}

/** El perfil de la idea con la estructura de la identificación en la MGA. */
export function VistaPerfilIdea({ perfil }: { perfil: PerfilIdea }) {
  const c = perfil.clasificacion;
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h3 className="text-base leading-snug font-semibold text-slate-900 dark:text-slate-100">{perfil.nombre}</h3>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{perfil.resumen}</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Bloque titulo="Problema central">
          <p>{perfil.problema}</p>
        </Bloque>
        <Bloque titulo="Objetivo general">
          <p>{perfil.objetivoGeneral}</p>
        </Bloque>
        <Bloque titulo="Causas">
          <Lista items={perfil.causas} />
        </Bloque>
        <Bloque titulo="Efectos">
          <Lista items={perfil.efectos} />
        </Bloque>
        <Bloque titulo="Objetivos específicos">
          <Lista items={perfil.objetivosEspecificos} />
        </Bloque>
        <Bloque titulo="Alternativa">
          <p>{perfil.alternativa.descripcion}</p>
          {perfil.alternativa.productos.length > 0 && (
            <div className="mt-2">
              <Lista items={perfil.alternativa.productos} />
            </div>
          )}
        </Bloque>
        <Bloque titulo="Población">
          <p>{perfil.poblacion.descripcion}</p>
          {perfil.poblacion.cantidad !== null && (
            <p className="mt-1 text-slate-600 dark:text-slate-300">
              {formatoNumero.format(perfil.poblacion.cantidad)} personas
              {perfil.poblacion.fuente ? `, según ${perfil.poblacion.fuente}` : ""}
            </p>
          )}
        </Bloque>
        <Bloque titulo="Localización">
          <p>{perfil.localizacion}</p>
        </Bloque>
        {perfil.vinculoEmergencia && (
          <Bloque titulo="Vínculo con la emergencia">
            <p>{perfil.vinculoEmergencia}</p>
          </Bloque>
        )}
        {perfil.costoEstimado && (
          <Bloque titulo="Costo estimado">
            <p className="font-medium">{perfil.costoEstimado.rango}</p>
            <p className="mt-1 text-slate-600 dark:text-slate-300">{perfil.costoEstimado.base}</p>
          </Bloque>
        )}
      </div>

      {perfil.alineacion.length > 0 && (
        <Bloque titulo="Alineación con planes">
          <ul className="space-y-1.5">
            {perfil.alineacion.map((a, i) => (
              <li key={i}>
                <span className="font-medium">{a.instrumento}.</span> {a.como}
              </li>
            ))}
          </ul>
        </Bloque>
      )}

      <Bloque titulo="Clasificación propuesta">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-3 dark:bg-white/5">
          <Dato nombre="Modalidad" valor={c.modalidad && MODALIDADES_PROYECTO[c.modalidad].nombre} />
          <Dato nombre="Línea de inversión" valor={c.lineaInversion && NOMBRES_LINEA_INVERSION[c.lineaInversion]} />
          <Dato nombre="Tipo de intervención" valor={c.tipoIntervencion && TIPOS_INTERVENCION[c.tipoIntervencion].nombre} />
          <Dato nombre="Tipología" valor={nombreTipologia(c.tipologia)} />
          <Dato nombre="Fase de presentación" valor={c.fase && FASES_PROYECTO[c.fase].nombre} />
        </dl>
        <p className="mt-2 text-slate-600 dark:text-slate-300">{c.justificacion}</p>
      </Bloque>

      {perfil.soportes.length > 0 && (
        <Bloque titulo="Soportes por conseguir">
          <ul className="space-y-2">
            {perfil.soportes.map((s, i) => (
              <li key={i} className="flex items-start gap-2">
                <FileText size={14} className="mt-1 shrink-0 text-slate-400" />
                <span>
                  <span className="font-medium">{s.documento}</span>
                  <span className="text-slate-500 dark:text-slate-400">. Lo expide {s.expide}. {s.motivo}</span>
                </span>
              </li>
            ))}
          </ul>
        </Bloque>
      )}

      {perfil.vacios.length > 0 && (
        <Bloque titulo="Datos por confirmar">
          <Lista items={perfil.vacios} />
        </Bloque>
      )}

      {perfil.fuentes.length > 0 && (
        <Bloque titulo="Fuentes">
          <ul className="space-y-1.5">
            {perfil.fuentes.map((f, i) => (
              <li key={i} className="text-sm">
                {enlazable(f.url) ? (
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
                  >
                    {f.titulo}
                    <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="font-medium">{f.documento ?? f.titulo}</span>
                )}
                <span className="text-slate-500 dark:text-slate-400">. {f.aporta}</span>
              </li>
            ))}
          </ul>
        </Bloque>
      )}
    </div>
  );
}
