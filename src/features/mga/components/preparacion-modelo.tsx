"use client";

import type { AlternativaMga, BeneficioMga, FactorLocalizacion, ModeloMga, NecesidadMga, RiesgoMga, TipoRiesgo } from "@/db/schema/modelos-mga";
import { FACTORES_LOCALIZACION, NOMBRE_FACTOR } from "../domain/localizacion";
import { ID_OPERACION } from "../domain/operaciones";
import { NOMBRE_TIPO_RIESGO } from "../domain/riesgos";
import { AgregarTexto, BotonQuitar, CifraModelo, EditorVinculos, SelectorSimple, TextoEditable } from "./edicion-modelo";
import { DETALLE, SUBTITULO, TARJETA, VACIO } from "./estilos";

const PROBABILIDAD = ["Raro", "Improbable", "Moderado", "Probable", "Casi seguro"] as const;
const IMPACTO = ["Insignificante", "Menor", "Moderado", "Mayor", "Catastrófico"] as const;
const ESCALA = [1, 2, 3, 4, 5] as const;
const TIPOS_BENEFICIO = { beneficio: "Beneficio", costo_evitado: "Costo evitado", ingreso: "Ingreso" } as const;

/**
 * Los años que escribió una persona: "2024, 2025" o un rango, "2024-2026".
 * Null si no hay ninguno, para no vaciar la serie por un error de escritura.
 */
function leerAnios(texto: string): number[] | null {
  const anios = new Set<number>();
  for (const parte of texto.split(/[,;\s]+/)) {
    const rango = parte.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
    if (rango) {
      const [desde, hasta] = [Number(rango[1]), Number(rango[2])].sort((a, b) => a - b);
      for (let a = desde; a <= hasta && anios.size <= 30; a++) anios.add(a);
    } else if (/^\d{4}$/.test(parte)) {
      anios.add(Number(parte));
    }
  }
  return anios.size > 0 ? [...anios] : null;
}

/** Los años de una serie como se escriben: un rango si son seguidos. */
function aniosTexto(serie: { anio: number }[]): string {
  const anios = serie.map((s) => s.anio);
  if (anios.length === 0) return "";
  const seguidos = anios.every((a, i) => i === 0 || a === anios[i - 1] + 1);
  return seguidos && anios.length > 2 ? `${anios[0]}-${anios.at(-1)}` : anios.join(", ");
}

/**
 * La preparación del proyecto en la MGA: alternativas, necesidades (oferta,
 * demanda y déficit), riesgos, operación y mantenimiento y beneficios. Se
 * editan en su sitio como el resto del modelo, y cada cifra lleva su respaldo.
 */
export function PreparacionModelo({ modelo }: { modelo: ModeloMga }) {
  const { preparacion } = modelo;
  return (
    <div className={`${TARJETA} space-y-6`}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Preparación</h3>
        <p className={DETALLE}>El documento técnico y la plantilla MGA toman de aquí las alternativas, los riesgos, la oferta y la demanda y la operación.</p>
      </div>
      <Alternativas alternativas={preparacion.alternativas} />
      <Tecnico preparacion={preparacion} />
      <Necesidades necesidades={preparacion.necesidades} />
      <Riesgos modelo={modelo} />
      <Operacion operacion={preparacion.operacion} />
      <Beneficios beneficios={preparacion.beneficios} />
    </div>
  );
}

function Alternativas({ alternativas }: { alternativas: AlternativaMga[] }) {
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Alternativas</p>
      {alternativas.length === 0 ? (
        <p className={VACIO}>Sin alternativas. La del proyecto sale de la idea al armar el modelo.</p>
      ) : (
        <ul className="space-y-2">
          {alternativas.map((a) => (
            <li key={a.id} className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium">
                  <TextoEditable texto={a.nombre} vacio="Sin nombre" etiqueta="el nombre de la alternativa" operacion={(nombre) => ({ op: "cambiarAlternativa", id: a.id, nombre })} />
                </span>
                <BotonQuitar id={a.id} que={`la alternativa "${a.nombre}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                <SelectorSimple
                  etiqueta="Decisión"
                  valor={a.seleccionada ? "si" : "no"}
                  opciones={[
                    { valor: "si", texto: "La del proyecto" },
                    { valor: "no", texto: "Descartada" },
                  ]}
                  operacion={(valor) => ({ op: "cambiarAlternativa", id: a.id, seleccionada: valor === "si" })}
                />
                <TextoEditable texto={a.motivo} prefijo="Motivo:" vacio="Sin motivo" etiqueta="el motivo" operacion={(motivo) => ({ op: "cambiarAlternativa", id: a.id, motivo })} />
              </span>
              <span className={`block ${DETALLE}`}>
                <TextoEditable texto={a.descripcion} vacio="Sin descripción" etiqueta="la descripción de la alternativa" multilinea operacion={(descripcion) => ({ op: "cambiarAlternativa", id: a.id, descripcion })} />
              </span>
              {a.seleccionada ? (
                <p className={DETALLE}>Su costo de inversión es el total del presupuesto.</p>
              ) : (
                <CifraModelo etiqueta="Costo de inversión" ruta={{ dato: "costo_alternativa", id: a.id }} dato={a.costoInversion} formato={{ tipo: "numero", sufijo: "pesos" }} />
              )}
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto etiqueta="Agregar alternativa" operacion={(nombre) => ({ op: "agregarAlternativa", nombre, descripcion: "", motivo: "", seleccionada: false })} />
    </section>
  );
}

/** El análisis técnico de la alternativa del proyecto y los factores que pesaron en su localización. */
function Tecnico({ preparacion }: { preparacion: ModeloMga["preparacion"] }) {
  const factores = preparacion.factoresLocalizacion ?? [];
  return (
    <section className="space-y-2">
      <div className="space-y-1">
        <p className={SUBTITULO}>Análisis técnico</p>
        <p className="text-sm text-slate-800 dark:text-slate-200">
          <TextoEditable
            texto={preparacion.analisisTecnico ?? ""}
            vacio="Sin análisis técnico"
            etiqueta="el análisis técnico"
            multilinea
            operacion={(texto) => ({ op: "texto", campo: "analisisTecnico", texto })}
          />
        </p>
      </div>
      <div className={`space-y-1 ${DETALLE}`}>
        <p className={SUBTITULO}>Factores de localización</p>
        <EditorVinculos
          etiqueta="Factores que pesaron en la localización"
          multiple
          opciones={FACTORES_LOCALIZACION.map((f) => ({ id: f, texto: NOMBRE_FACTOR[f] }))}
          seleccion={factores}
          operacion={(ids) => ({ op: "localizacion", factores: ids as FactorLocalizacion[] })}
          resumen={factores.length > 0 ? factores.map((f) => NOMBRE_FACTOR[f]).join(", ") : "Sin factores"}
        />
      </div>
    </section>
  );
}

function Necesidades({ necesidades }: { necesidades: NecesidadMga[] }) {
  const actual = new Date().getFullYear();
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Oferta y demanda</p>
      {necesidades.length === 0 ? (
        <p className={VACIO}>Sin bienes o servicios medidos.</p>
      ) : (
        <ul className="space-y-3">
          {necesidades.map((n) => (
            <li key={n.id} className="space-y-1 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium">
                  <TextoEditable texto={n.bien} vacio="Sin nombre" etiqueta="el bien o servicio" operacion={(bien) => ({ op: "cambiarNecesidad", id: n.id, bien })} />
                </span>
                <BotonQuitar id={n.id} que={`la necesidad "${n.bien}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                <TextoEditable texto={n.unidad} prefijo="Unidad" vacio="Sin unidad" etiqueta="la unidad" operacion={(unidad) => ({ op: "cambiarNecesidad", id: n.id, unidad })} />
                <TextoEditable
                  texto={aniosTexto(n.serie)}
                  prefijo="Años"
                  vacio="Sin años"
                  etiqueta="los años de la serie"
                  operacion={(texto) => ({ op: "cambiarNecesidad", id: n.id, anios: leerAnios(texto) ?? n.serie.map((s) => s.anio) })}
                />
              </span>
              <ul className="space-y-1.5 border-l border-slate-200 pl-3 dark:border-white/10">
                {n.serie.map((s) => (
                  <li key={s.anio} className="space-y-0.5">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {s.anio}
                      {s.oferta.valor !== null && s.demanda.valor !== null && (
                        <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">Déficit {(s.demanda.valor - s.oferta.valor).toLocaleString("es-CO")}</span>
                      )}
                    </p>
                    <CifraModelo etiqueta="Oferta" ruta={{ dato: "oferta", id: n.id, anio: s.anio }} dato={s.oferta} formato={{ tipo: "numero", sufijo: n.unidad || undefined }} />
                    <CifraModelo etiqueta="Demanda" ruta={{ dato: "demanda", id: n.id, anio: s.anio }} dato={s.demanda} formato={{ tipo: "numero", sufijo: n.unidad || undefined }} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto
        etiqueta="Agregar bien o servicio"
        operacion={(bien) => ({ op: "agregarNecesidad", bien, unidad: "", anios: [actual - 2, actual - 1, actual] })}
      />
    </section>
  );
}

function Riesgos({ modelo }: { modelo: ModeloMga }) {
  const { riesgos, productos } = modelo.preparacion;
  const opcionesNivel = [
    { valor: "proposito", texto: "Del objetivo general" },
    ...productos.map((p) => ({ valor: `componente:${p.id}`, texto: `Del producto ${p.nombre}` })),
    ...productos.flatMap((p) => p.actividades.map((a) => ({ valor: `actividad:${a.id}`, texto: `De la actividad ${a.nombre}` }))),
  ];
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Riesgos</p>
      {riesgos.length === 0 ? (
        <p className={VACIO}>Sin riesgos.</p>
      ) : (
        <ul className="space-y-3">
          {riesgos.map((r) => (
            <Riesgo key={r.id} riesgo={r} opcionesNivel={opcionesNivel} />
          ))}
        </ul>
      )}
      <AgregarTexto
        etiqueta="Agregar riesgo"
        operacion={(descripcion) => ({
          op: "agregarRiesgo",
          nivel: "proposito",
          refId: null,
          tipo: "operacional",
          descripcion,
          probabilidad: 3,
          impacto: 3,
          efectos: "",
          mitigacion: "",
        })}
      />
    </section>
  );
}

function Riesgo({ riesgo: r, opcionesNivel }: { riesgo: RiesgoMga; opcionesNivel: { valor: string; texto: string }[] }) {
  const nivel = r.nivel === "proposito" ? "proposito" : `${r.nivel}:${r.refId}`;
  return (
    <li className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
      <span className="flex items-start gap-1">
        <span className="min-w-0 flex-1">
          <TextoEditable texto={r.descripcion} vacio="Sin descripción" etiqueta="la descripción del riesgo" operacion={(descripcion) => ({ op: "cambiarRiesgo", id: r.id, descripcion })} />
        </span>
        <BotonQuitar id={r.id} que={`el riesgo "${r.descripcion}"`} />
      </span>
      <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
        <SelectorSimple
          etiqueta="De qué es el riesgo"
          valor={nivel}
          opciones={opcionesNivel}
          operacion={(valor) => {
            const [nuevo, refId] = valor.split(":") as [RiesgoMga["nivel"], string | undefined];
            return { op: "cambiarRiesgo", id: r.id, nivel: nuevo, refId: refId ?? null };
          }}
        />
        <SelectorSimple
          etiqueta="Tipo de riesgo"
          valor={r.tipo}
          opciones={Object.entries(NOMBRE_TIPO_RIESGO).map(([valor, texto]) => ({ valor, texto }))}
          operacion={(tipo) => ({ op: "cambiarRiesgo", id: r.id, tipo: tipo as TipoRiesgo })}
        />
        <SelectorSimple
          etiqueta="Probabilidad"
          valor={String(r.probabilidad)}
          opciones={ESCALA.map((n) => ({ valor: String(n), texto: `Probabilidad ${n}, ${PROBABILIDAD[n - 1].toLowerCase()}` }))}
          operacion={(valor) => ({ op: "cambiarRiesgo", id: r.id, probabilidad: Number(valor) as RiesgoMga["probabilidad"] })}
        />
        <SelectorSimple
          etiqueta="Impacto"
          valor={String(r.impacto)}
          opciones={ESCALA.map((n) => ({ valor: String(n), texto: `Impacto ${n}, ${IMPACTO[n - 1].toLowerCase()}` }))}
          operacion={(valor) => ({ op: "cambiarRiesgo", id: r.id, impacto: Number(valor) as RiesgoMga["impacto"] })}
        />
      </span>
      <span className={`block ${DETALLE}`}>
        <TextoEditable texto={r.efectos} prefijo="Efectos:" vacio="Sin efectos" etiqueta="los efectos del riesgo" operacion={(efectos) => ({ op: "cambiarRiesgo", id: r.id, efectos })} />
      </span>
      <span className={`block ${DETALLE}`}>
        <TextoEditable texto={r.mitigacion} prefijo="Mitigación:" vacio="Sin mitigación" etiqueta="la mitigación del riesgo" operacion={(mitigacion) => ({ op: "cambiarRiesgo", id: r.id, mitigacion })} />
      </span>
      <span className={`block ${DETALLE}`}>
        <TextoEditable
          texto={r.supuesto ?? ""}
          prefijo="Supuesto:"
          vacio="Sin supuesto"
          etiqueta="el supuesto, la condición que se debe cumplir"
          operacion={(supuesto) => ({ op: "cambiarRiesgo", id: r.id, supuesto })}
        />
      </span>
    </li>
  );
}

function Operacion({ operacion }: { operacion: ModeloMga["preparacion"]["operacion"] }) {
  return (
    <section className="space-y-1">
      <p className={SUBTITULO}>Operación y mantenimiento</p>
      {operacion ? (
        <div className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
          <span className="flex items-start gap-1">
            <span className="min-w-0 flex-1 font-medium">
              <TextoEditable texto={operacion.responsable} vacio="Sin responsable" etiqueta="quién opera y mantiene" operacion={(responsable) => ({ op: "operacion", responsable })} />
            </span>
            <BotonQuitar id={ID_OPERACION} que="la operación y el mantenimiento" />
          </span>
          <span className={`block ${DETALLE}`}>
            <TextoEditable texto={operacion.descripcion} vacio="Sin decir qué asume" etiqueta="qué asume" multilinea operacion={(descripcion) => ({ op: "operacion", descripcion })} />
          </span>
          <CifraModelo etiqueta="Costo anual" ruta={{ dato: "costo_operacion" }} dato={operacion.costoAnual} formato={{ tipo: "numero", sufijo: "pesos" }} />
        </div>
      ) : (
        <p className={VACIO}>No dice quién opera y mantiene lo que deja el proyecto.</p>
      )}
      {!operacion && <AgregarTexto etiqueta="Agregar quién opera y mantiene" operacion={(responsable) => ({ op: "operacion", responsable })} />}
    </section>
  );
}

function Beneficios({ beneficios }: { beneficios: BeneficioMga[] }) {
  const siguiente = new Date().getFullYear() + 1;
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Beneficios e ingresos</p>
      {beneficios.length === 0 ? (
        <p className={VACIO}>Sin beneficios.</p>
      ) : (
        <ul className="space-y-3">
          {beneficios.map((b) => (
            <li key={b.id} className="space-y-1 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium">
                  <TextoEditable texto={b.descripcion} vacio="Sin descripción" etiqueta="el beneficio" operacion={(descripcion) => ({ op: "cambiarBeneficio", id: b.id, descripcion })} />
                </span>
                <BotonQuitar id={b.id} que={`el beneficio "${b.descripcion}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                <SelectorSimple
                  etiqueta="Tipo"
                  valor={b.tipo}
                  opciones={Object.entries(TIPOS_BENEFICIO).map(([valor, texto]) => ({ valor, texto }))}
                  operacion={(tipo) => ({ op: "cambiarBeneficio", id: b.id, tipo: tipo as BeneficioMga["tipo"] })}
                />
                <TextoEditable texto={b.unidad} prefijo="Medido en" vacio="Sin unidad" etiqueta="la unidad" operacion={(unidad) => ({ op: "cambiarBeneficio", id: b.id, unidad })} />
                <TextoEditable
                  texto={aniosTexto(b.serie)}
                  prefijo="Años"
                  vacio="Sin años"
                  etiqueta="los años del beneficio"
                  operacion={(texto) => ({ op: "cambiarBeneficio", id: b.id, anios: leerAnios(texto) ?? b.serie.map((s) => s.anio) })}
                />
              </span>
              <ul className="space-y-1.5 border-l border-slate-200 pl-3 dark:border-white/10">
                {b.serie.map((s) => (
                  <li key={s.anio} className="space-y-0.5">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{s.anio}</p>
                    <CifraModelo etiqueta="Cantidad" ruta={{ dato: "beneficio_cantidad", id: b.id, anio: s.anio }} dato={s.cantidad} formato={{ tipo: "numero", sufijo: b.unidad || undefined }} />
                    <CifraModelo etiqueta="Valor unitario" ruta={{ dato: "beneficio_valor", id: b.id, anio: s.anio }} dato={s.valorUnitario} formato={{ tipo: "numero", sufijo: "pesos" }} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto
        etiqueta="Agregar beneficio"
        operacion={(descripcion) => ({
          op: "agregarBeneficio",
          tipo: "beneficio",
          descripcion,
          unidad: "",
          anios: Array.from({ length: 5 }, (_, i) => siguiente + i),
        })}
      />
    </section>
  );
}
