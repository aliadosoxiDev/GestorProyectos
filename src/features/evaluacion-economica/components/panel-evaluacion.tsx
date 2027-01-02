"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import type { FuenteFinanciacionMga, ModeloMga } from "@/db/schema/modelos-mga";
import { AgregarTexto, BotonQuitar, CifraModelo, EdicionModelo, SelectorSimple, TextoEditable } from "@/features/mga/components/edicion-modelo";
import { Coherencia, Seguimiento } from "@/features/mga/components/panel-modelo-mga";
import { PendientesModelo } from "@/features/mga/components/pendientes-modelo";
import { vistaDelModulo } from "@/features/mga/domain/modulos";
import { DETALLE, SUBTITULO, TARJETA, VACIO } from "@/features/mga/components/estilos";
import { NOMBRE_METODO } from "@/features/mga/domain/operaciones";
import type { VistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { leerCifra } from "@/lib/leer-cifra";
import type { AnalisisEconomico } from "../domain/analisis";
import type { EvaluacionCalculada } from "../domain/flujo";

const TIPOS_FUENTE: Record<FuenteFinanciacionMga["tipo"], string> = {
  oxi: "Obras por impuestos",
  entidad_territorial: "Entidad territorial",
  otra: "Otra fuente",
};

const decimal = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** Un año escrito por una persona, o null si no lo es. */
function leerAnio(texto: string): number | null {
  const n = Number(texto.trim());
  return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : null;
}

/**
 * Los módulos de Evaluación y de Programación de la MGA. Evaluación: cómo se
 * evalúa y lo que calcula el código (flujo, indicadores y sensibilidad).
 * Programación: indicadores de gestión, fuentes de financiación contra el
 * total, metas por vigencia, focalización y regionalización. Se edita en su sitio como el resto del modelo MGA.
 */
export function PanelEvaluacionEconomica({ modulo, vista, analisis, editable }: { modulo: "evaluacion" | "programacion"; vista: VistaModelo; analisis: AnalisisEconomico | null; editable: boolean }) {
  if (!vista.fila || !analisis) return null;
  const { modelo, proyectoId } = vista.fila;
  const { pendientes, coherencia } = vistaDelModulo(vista, modulo);
  return (
    <EdicionModelo soportes={vista.soportes} proyectoId={proyectoId} editable={editable}>
      <div className="space-y-4">
        <PendientesModelo vista={{ ...vista, pendientes }} />
        {coherencia.length > 0 && <Coherencia observaciones={coherencia} />}
        <div className={`${TARJETA} space-y-6`}>
          {modulo === "evaluacion" ? (
            <>
              <p className={DETALLE}>El código calcula el flujo, los indicadores y la sensibilidad con el presupuesto, la operación y los beneficios del modelo. Nada se calcula a mano.</p>
              <ComoSeEvalua modelo={modelo} analisis={analisis} />
              <Clasificaciones modelo={modelo} analisis={analisis} />
              <Resultado analisis={analisis} />
            </>
          ) : (
            <>
              <Seguimiento titulo="Indicadores de gestión" mide="gestion" indicadores={modelo.programacion.indicadoresGestion ?? []} />
              <Fuentes modelo={modelo} analisis={analisis} />
              <MetasPorVigencia modelo={modelo} />
              <Focalizacion modelo={modelo} />
              <Regionalizacion analisis={analisis} />
            </>
          )}
        </div>
      </div>
    </EdicionModelo>
  );
}

function Clasificaciones({ modelo, analisis }: { modelo: ModeloMga; analisis: AnalisisEconomico }) {
  const catalogos = analisis.disponibles.find((p) => p.codigo === modelo.evaluacion.parametros)?.catalogos;
  if (!catalogos) return null;
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Razones precio cuenta por concepto</p>
      <p className={DETALLE}>Clasifica cada costo y beneficio. Marca como activo solo lo que se deprecia. Se calcula el saldo por depreciación lineal desde el fin de la inversión hasta el cierre.</p>
      {analisis.conceptos.map((c) => {
        const opciones = catalogos[c.hoja].registros.map((r) => ({
          valor: String(r.fila),
          texto: r.nombre + " (RPC " + decimal(r.rpc) + ("vidaUtilAnios" in r ? ", " + r.vidaUtilAnios + " años" : "") + ")",
        }));
        return (
          <div key={c.clave} className={`grid min-w-0 gap-1 sm:grid-cols-2 ${DETALLE}`}>
            <span>{c.nombre}{c.hoja === "insumos" && " (" + pesos(c.mercado) + ")"}</span>
            {c.fijo ? <span>{opciones.find((o) => o.valor === String(c.fila))?.texto}</span> : (
              <SelectorSimple
                etiqueta={"Clasificación de " + c.nombre}
                valor={c.fila === null ? "" : String(c.fila)}
                opciones={[{ valor: "", texto: c.partes ? "Desglosado" : c.hoja === "depreciacion" ? "Sin depreciación" : "Por clasificar" }, ...opciones]}
                operacion={(valor) => ({ op: "clasificarRpc", clave: c.clave, fila: valor ? Number(valor) : null })}
              />
            )}
            {c.partes && (
              <span className="sm:col-span-2">
                {c.partes.map((p) => `${catalogos.insumos.registros.find((r) => r.fila === p.fila)?.nombre} ${porcentaje(p.proporcion)}`).join(", ")}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}

function ComoSeEvalua({ modelo, analisis }: { modelo: ModeloMga; analisis: AnalisisEconomico }) {
  const ev = modelo.evaluacion;
  const elegidos = analisis.disponibles.find((p) => p.codigo === ev.parametros);
  return (
    <section className="space-y-1.5">
      <p className={SUBTITULO}>Cómo se evalúa</p>
      <div className={`flex flex-wrap gap-x-4 gap-y-1 ${DETALLE}`}>
        <SelectorSimple
          etiqueta="Método"
          valor={ev.metodo ?? ""}
          opciones={[{ valor: "", texto: "Método sin fijar" }, ...Object.entries(NOMBRE_METODO).map(([valor, texto]) => ({ valor, texto: `Método ${texto}` }))]}
          operacion={(valor) => ({ op: "evaluacion", metodo: valor === "" ? null : (valor as keyof typeof NOMBRE_METODO) })}
        />
        <TextoEditable
          texto={ev.anioInicio === null ? "" : String(ev.anioInicio)}
          prefijo="Año 0"
          vacio="Año 0 sin fijar"
          etiqueta="el año de la primera inversión"
          operacion={(texto) => {
            const anio = leerAnio(texto);
            return texto.trim() === "" ? { op: "evaluacion", anioInicio: null } : anio === null ? null : { op: "evaluacion", anioInicio: anio };
          }}
        />
        <TextoEditable
          texto={ev.horizonteAnios === null ? "" : String(ev.horizonteAnios)}
          prefijo="Horizonte en años"
          vacio="Horizonte sin fijar"
          etiqueta="el horizonte de evaluación en años"
          operacion={(texto) => {
            const n = Number(texto.trim());
            if (texto.trim() === "") return { op: "evaluacion", horizonteAnios: null };
            return Number.isInteger(n) && n >= 1 && n <= 50 ? { op: "evaluacion", horizonteAnios: n } : null;
          }}
        />
        {analisis.disponibles.length > 0 && (
          <SelectorSimple
            etiqueta="Parámetros del DNP"
            valor={ev.parametros ?? ""}
            opciones={[
              { valor: "", texto: "Parámetros sin elegir" },
              ...(ev.parametros && !elegidos ? [{ valor: ev.parametros, texto: `${ev.parametros} (no está cargado)` }] : []),
              ...analisis.disponibles.map((p) => ({ valor: p.codigo, texto: `Parámetros ${p.nombre}` })),
            ]}
            operacion={(valor) => ({ op: "evaluacion", parametros: valor === "" ? null : valor })}
          />
        )}
      </div>
      {analisis.disponibles.length === 0 ? (
        <p className={VACIO}>Todavía no hay parámetros del DNP cargados. Sin la tasa de descuento y la razón precio cuenta, con su fuente, la evaluación no se calcula ni se exige para radicar.</p>
      ) : (
        elegidos && (
          <p className={DETALLE}>
            Tasa social de descuento {porcentaje(elegidos.tasaDescuento)}, razón precio cuenta {elegidos.rpcEstandar === null ? "por concepto" : decimal(elegidos.rpcEstandar)}. Fuente: {elegidos.fuente}.
          </p>
        )
      )}
    </section>
  );
}

function Resultado({ analisis }: { analisis: AnalisisEconomico }) {
  const { resultado } = analisis;
  if (analisis.disponibles.length === 0 && resultado.estado === "incompleta") return null;
  if (resultado.estado === "incompleta") {
    return (
      <section className="space-y-1">
        <p className={SUBTITULO}>Resultado</p>
        <p className="text-sm text-slate-700 dark:text-slate-300">Para calcular la evaluación falta:</p>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          {resultado.faltan.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </section>
    );
  }
  return <Calculada evaluacion={resultado} />;
}

function Calculada({ evaluacion: e }: { evaluacion: EvaluacionCalculada }) {
  const i = e.indicadores;
  const costoBeneficio = e.metodo === "costo_beneficio";
  const cifras: [string, string][] = [
    ["Valor presente de los costos", pesos(i.vpc)],
    ...(costoBeneficio
      ? ([
          ["Valor presente de los beneficios", pesos(i.vpb!)],
          ...(i.vps > 0 ? [["Valor presente del salvamento", pesos(i.vps)]] : []),
          ["Valor presente neto", pesos(i.vpn!)],
          ["Tasa interna de retorno", i.tir === null ? "No se calcula con este flujo" : porcentaje(i.tir)],
          ["Relación beneficio costo", i.rbc === null ? "Sin costos" : decimal(i.rbc)],
        ] as [string, string][])
      : []),
    ["Costo anual equivalente", pesos(i.cae)],
    ...(i.costoPorBeneficiario === null ? [] : ([["Costo por beneficiario", pesos(i.costoPorBeneficiario)]] as [string, string][])),
  ];
  return (
    <section className="space-y-3">
      <p className={SUBTITULO}>Resultado a precios cuenta</p>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {cifras.map(([nombre, valor]) => (
          <div key={nombre} className="flex justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400">{nombre}</dt>
            <dd className="text-slate-800 tabular-nums dark:text-slate-200">{valor}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-1 pr-3 text-left font-medium">Año</th>
              <th className="py-1 pr-3 text-right font-medium">Inversión</th>
              <th className="py-1 pr-3 text-right font-medium">Operación</th>
              {costoBeneficio && <th className="py-1 pr-3 text-right font-medium">Beneficios</th>}
              <th className="py-1 pr-3 text-right font-medium">Salvamento</th>
              <th className="py-1 text-right font-medium">Flujo neto</th>
            </tr>
          </thead>
          <tbody className="text-slate-700 dark:text-slate-300">
            {e.flujo.map((f) => (
              <tr key={f.periodo} className="border-t border-slate-100 dark:border-white/5">
                <td className="py-1 pr-3">{f.anio ?? `Año ${f.periodo}`}</td>
                <td className="py-1 pr-3 text-right">{pesos(f.inversion)}</td>
                <td className="py-1 pr-3 text-right">{pesos(f.operacion)}</td>
                {costoBeneficio && <td className="py-1 pr-3 text-right">{pesos(f.beneficios)}</td>}
                <td className="py-1 pr-3 text-right">{pesos(f.salvamento)}</td>
                <td className="py-1 text-right">{pesos(f.neto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-0.5">
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Sensibilidad</p>
        <ul className={`space-y-0.5 ${DETALLE}`}>
          {e.sensibilidad.map((s) => (
            <li key={s.nombre} className="flex flex-wrap gap-x-3">
              <span>{s.nombre}</span>
              {s.vpn !== null ? <span>Valor presente neto {pesos(s.vpn)}</span> : <span>Valor presente de los costos {pesos(s.vpc)}</span>}
              {s.rbc !== null && <span>Relación beneficio costo {decimal(s.rbc)}</span>}
              {s.vpn === null && s.costoPorBeneficiario !== null && <span>Costo por beneficiario {pesos(s.costoPorBeneficiario)}</span>}
            </li>
          ))}
        </ul>
      </div>

      {e.sinRespaldo.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
          <CircleAlert size={14} className="mt-px shrink-0" />
          Supuestos sin respaldo: {e.sinRespaldo.join(", ")}. Confírmalos o búscales respaldo en la preparación antes de radicar.
        </p>
      )}
      {e.avisos.map((a) => (
        <p key={a} className={DETALLE}>
          {a}
        </p>
      ))}
    </section>
  );
}

function Fuentes({ modelo, analisis }: { modelo: ModeloMga; analisis: AnalisisEconomico }) {
  const { fuentes } = modelo.programacion;
  const f = analisis.financiacion;
  const vigencia = modelo.evaluacion.anioInicio ?? new Date().getFullYear();
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Fuentes de financiación</p>
      {fuentes.length === 0 ? (
        <p className={VACIO}>Sin fuentes. Juntas deben sumar el valor total del proyecto.</p>
      ) : (
        <ul className="space-y-2">
          {fuentes.map((fuente) => (
            <li key={fuente.id} className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium">
                  <TextoEditable texto={fuente.entidad} vacio="Sin entidad" etiqueta="quién aporta" operacion={(entidad) => ({ op: "cambiarFuente", id: fuente.id, entidad })} />
                </span>
                <BotonQuitar id={fuente.id} que={`la fuente "${fuente.entidad}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                <SelectorSimple
                  etiqueta="Tipo de fuente"
                  valor={fuente.tipo}
                  opciones={Object.entries(TIPOS_FUENTE).map(([valor, texto]) => ({ valor, texto }))}
                  operacion={(tipo) => ({ op: "cambiarFuente", id: fuente.id, tipo: tipo as FuenteFinanciacionMga["tipo"] })}
                />
                <TextoEditable
                  texto={String(fuente.vigencia)}
                  prefijo="Vigencia"
                  vacio="Sin vigencia"
                  etiqueta="la vigencia"
                  operacion={(texto) => {
                    const anio = leerAnio(texto);
                    return anio === null ? null : { op: "cambiarFuente", id: fuente.id, vigencia: anio };
                  }}
                />
              </span>
              <CifraModelo etiqueta="Aporte" ruta={{ dato: "fuente", id: fuente.id }} dato={fuente.valor} formato={{ tipo: "numero", sufijo: "pesos" }} />
            </li>
          ))}
        </ul>
      )}
      {f.total !== null && fuentes.length > 0 && (
        <p className={`flex items-start gap-1.5 text-xs ${f.cuadra ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
          {f.cuadra ? <CheckCircle2 size={14} className="mt-px shrink-0" /> : <CircleAlert size={14} className="mt-px shrink-0" />}
          Suman {pesos(f.suma)} de un total de {pesos(f.total)}.
          {!f.cuadra && (f.sinValor > 0 ? ` ${f.sinValor === 1 ? "Una fuente no dice" : `${f.sinValor} fuentes no dicen`} cuánto aporta.` : ` Faltan ${pesos(f.total - f.suma)}.`)}
        </p>
      )}
      {f.porVigencia.length > 1 && (
        <p className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
          {f.porVigencia.map((v) => (
            <span key={v.vigencia}>
              {v.vigencia}: {pesos(v.valor)}
            </span>
          ))}
        </p>
      )}
      <AgregarTexto etiqueta="Agregar fuente" operacion={(entidad) => ({ op: "agregarFuente", tipo: "oxi", entidad, vigencia })} />
    </section>
  );
}

function MetasPorVigencia({ modelo }: { modelo: ModeloMga }) {
  const indicadores = modelo.preparacion.productos.flatMap((p) => p.indicadores);
  const { metasPorVigencia: metas, fuentes } = modelo.programacion;
  const vigencias = [...new Set([...fuentes.map((f) => f.vigencia), ...metas.map((m) => m.vigencia), ...(modelo.evaluacion.anioInicio ? [modelo.evaluacion.anioInicio] : [])])].sort(
    (a, b) => a - b,
  );
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Metas por vigencia</p>
      {indicadores.length === 0 ? (
        <p className={VACIO}>Sin indicadores en la cadena de valor.</p>
      ) : vigencias.length === 0 ? (
        <p className={VACIO}>Fija el año 0 o agrega las fuentes por vigencia para repartir las metas.</p>
      ) : (
        <ul className="space-y-1.5">
          {indicadores.map((i) => {
            const propias = metas.filter((m) => m.indicadorId === i.id);
            const suma = propias.reduce((a, m) => a + m.meta, 0);
            return (
              <li key={i.id} className="space-y-0.5 text-sm">
                <p className="text-slate-800 dark:text-slate-200">
                  {i.nombre}
                  <span className={`ml-2 ${DETALLE}`}>
                    Meta {i.meta.valor === null ? "sin fijar" : decimal(i.meta.valor)}
                    {propias.length > 0 && `, por vigencia suman ${decimal(suma)}`}
                  </span>
                </p>
                <span className={`flex flex-wrap gap-x-4 ${DETALLE}`}>
                  {vigencias.map((v) => {
                    const meta = propias.find((m) => m.vigencia === v);
                    return (
                      <TextoEditable
                        key={v}
                        texto={meta ? decimal(meta.meta) : ""}
                        prefijo={`${v}:`}
                        vacio={`${v}: sin meta`}
                        etiqueta={`la meta de ${i.nombre} en ${v}`}
                        operacion={(texto) => {
                          const n = leerCifra(texto);
                          if (n === undefined) return null;
                          return { op: "metaVigencia", indicadorId: i.id, vigencia: v, meta: n };
                        }}
                      />
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Focalizacion({ modelo }: { modelo: ModeloMga }) {
  const { focalizacion } = modelo.programacion;
  return (
    <section className="space-y-2">
      <p className={SUBTITULO}>Focalización</p>
      {focalizacion.length === 0 ? (
        <p className={VACIO}>Sin categorías de focalización (víctimas, mujeres, grupos étnicos, población con discapacidad).</p>
      ) : (
        <ul className="space-y-1.5">
          {focalizacion.map((f) => (
            <li key={f.id} className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium">
                  <TextoEditable texto={f.categoria} vacio="Sin categoría" etiqueta="la categoría" operacion={(categoria) => ({ op: "cambiarFocalizacion", id: f.id, categoria })} />
                </span>
                <BotonQuitar id={f.id} que={`la focalización "${f.categoria}"`} />
              </span>
              <CifraModelo etiqueta="Beneficiarios" ruta={{ dato: "focalizacion", id: f.id }} dato={f.beneficiarios} formato={{ tipo: "numero", sufijo: "personas" }} />
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto etiqueta="Agregar categoría" operacion={(categoria) => ({ op: "agregarFocalizacion", categoria })} />
    </section>
  );
}

function Regionalizacion({ analisis }: { analisis: AnalisisEconomico }) {
  const r = analisis.regionalizacion;
  return (
    <section className="space-y-1">
      <p className={SUBTITULO}>Regionalización</p>
      {!r ? (
        <p className={VACIO}>Sale del presupuesto cuando todas sus cifras estén completas.</p>
      ) : (
        <>
          <ul className="space-y-0.5 text-sm">
            {r.municipios.map((m) => (
              <li key={m.municipio} className="flex justify-between gap-3">
                <span className="text-slate-700 dark:text-slate-300">{m.municipio}</span>
                <span className="text-slate-800 tabular-nums dark:text-slate-200">{pesos(m.valor)}</span>
              </li>
            ))}
            {r.sinRegionalizar > 0 && (
              <li className="flex justify-between gap-3 text-amber-700 dark:text-amber-400">
                <span>Costos directos sin municipio</span>
                <span className="tabular-nums">{pesos(r.sinRegionalizar)}</span>
              </li>
            )}
            {r.transversales > 0 && (
              <li className="flex justify-between gap-3 text-slate-500 dark:text-slate-400">
                <span>Costos transversales y financieros</span>
                <span className="tabular-nums">{pesos(r.transversales)}</span>
              </li>
            )}
          </ul>
          <p className={DETALLE}>
            Cada partida va al municipio de sus sitios en proporción a las cantidades. Los costos transversales no tienen regla de reparto entre municipios y se muestran aparte.
          </p>
        </>
      )}
    </section>
  );
}
