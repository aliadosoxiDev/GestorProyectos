"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import type { SeveridadObservacion } from "@/db/schema/ideaciones";
import type { IndicadorSeguimientoMga, ModeloMga, NodoArbolMga, ParticipanteMga, ProductoMga, SitioMga } from "@/db/schema/modelos-mga";
import { formatoFechaCorta } from "@/lib/formato";
import type { ObservacionModelo } from "../domain/coherencia";
import type { CostosCadena } from "../domain/costos-cadena";
import type { VistaModelo } from "../server/obtener-vista-modelo";
import { DETALLE, SUBTITULO, TARJETA, VACIO } from "./estilos";
import { PendientesModelo } from "./pendientes-modelo";
import { vistaDelModulo } from "../domain/modulos";
import { Alternativas, PreparacionModelo } from "./preparacion-modelo";
import { BotonArmarModelo } from "./boton-armar-modelo";
import {
  AgregarSitio,
  AgregarTexto,
  BotonQuitar,
  CifraModelo,
  CodigoDnp,
  EdicionModelo,
  EditorVinculos,
  SelectorSimple,
  TextoEditable,
} from "./edicion-modelo";


const MOTIVOS = {
  aprobar_formulacion: "Al aprobar el documento técnico",
  declarar_listo: "Al declararlo listo",
  radicar: "Al radicarlo",
  responder_observaciones: "Al responder observaciones de la radicación",
} as const;
const INSTRUMENTOS = {
  pnd: "Plan Nacional de Desarrollo",
  departamental: "Plan departamental",
  municipal: "Plan municipal",
  sectorial: "Política sectorial",
  reconstruccion: "Plan de reconstrucción",
} as const;
const ACTORES = ["Nacional", "Departamental", "Municipal", "Otro"] as const;
const POSICIONES = { cooperante: "Cooperante", beneficiario: "Beneficiario", oponente: "Oponente", perjudicado: "Perjudicado" } as const;

const enPesos = (valor: number | null) => (valor === null ? "Por confirmar" : `$ ${Math.round(valor).toLocaleString("es-CO")}`);
const ETAPAS = { preinversion: "Preinversión", inversion: "Inversión", operacion: "Operación" } as const;

/**
 * Un módulo del modelo MGA del proyecto, Identificación o Preparación, cada
 * cifra con su respaldo y con las observaciones que se corrigen en él. Se arma desde la idea aprobada, los árboles del
 * documento técnico y el presupuesto. Con `editable`, el equipo lo cambia en
 * su sitio (textos, vínculos, códigos, cifras y su respaldo) y lo vuelve a
 * armar cuando una fuente cambió.
 */
export function PanelModeloMga({ modulo, proyectoId, vista, costos, editable }: { modulo: "identificacion" | "preparacion"; proyectoId: string; vista: VistaModelo; costos: CostosCadena | null; editable: boolean }) {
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
  const { pendientes, coherencia } = vistaDelModulo(vista, modulo);
  return (
    <EdicionModelo soportes={vista.soportes} proyectoId={proyectoId} editable={editable}>
      <div className="space-y-4">
        <div className={`${TARJETA} flex flex-wrap items-start justify-between gap-3`}>
          <div className="min-w-0 space-y-1 text-sm text-slate-600 dark:text-slate-300">
            <p>
              Versión {fila.version}, actualizada el {formatoFechaCorta(fila.updatedAt)}. Armada con {fuentesTexto(fila.fuentes)}.
              {editable && " Cambia cualquier texto, vínculo o cifra en su sitio, o pídeselo a Hugo en el chat."}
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

        <PendientesModelo vista={{ ...vista, pendientes }} />
        <Coherencia observaciones={coherencia} />
        {modulo === "identificacion" ? (
          <>
            <Identificacion modelo={modelo} />
            <Participantes participantes={modelo.identificacion.participantes} />
            <div className={TARJETA}>
              <Alternativas alternativas={modelo.preparacion.alternativas} />
            </div>
          </>
        ) : (
          <>
            <Sitios modelo={modelo} municipios={vista.municipios} />
            <CadenaValor modelo={modelo} componentes={vista.componentes} costos={costos} />
            <PreparacionModelo modelo={modelo} />
          </>
        )}
      </div>
    </EdicionModelo>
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
export function Coherencia({ observaciones }: { observaciones: ObservacionModelo[] }) {
  if (observaciones.length === 0) {
    return (
      <div className={`${TARJETA} flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300`}>
        <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        Sin observaciones de coherencia en este módulo.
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
              <p className={DETALLE}>{o.sugerencia}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Identificacion({ modelo }: { modelo: ModeloMga }) {
  const { problema, causas, efectos, poblacion, objetivoGeneral, objetivosEspecificos, alineacion } = modelo.identificacion;
  const directas = causas.filter((c) => c.padreId === null).map((c) => ({ id: c.id, texto: c.texto }));
  const textoCausa = new Map(causas.map((c) => [c.id, c.texto]));
  return (
    <div className={`${TARJETA} space-y-5`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Identificación</h3>

      <div className="space-y-1">
        <p className={SUBTITULO}>Problema central</p>
        <p className="text-sm text-slate-800 dark:text-slate-200">
          <TextoEditable texto={problema.enunciado} vacio="Sin enunciar" etiqueta="el problema central" multilinea operacion={(texto) => ({ op: "texto", campo: "problema", texto })} />
        </p>
        <CifraModelo etiqueta="Magnitud" ruta={{ dato: "magnitud" }} dato={problema.magnitud} formato={{ tipo: "magnitud" }} />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Arbol titulo="Causas" arbol="causas" nodos={causas} />
        <Arbol titulo="Efectos" arbol="efectos" nodos={efectos} />
      </div>

      <div className="space-y-2">
        <p className={SUBTITULO}>Objetivos</p>
        <p className="text-sm text-slate-800 dark:text-slate-200">
          <TextoEditable texto={objetivoGeneral} vacio="Sin objetivo general" etiqueta="el objetivo general" multilinea operacion={(texto) => ({ op: "texto", campo: "objetivoGeneral", texto })} />
        </p>
        {objetivosEspecificos.length === 0 ? (
          <p className={VACIO}>Sin objetivos específicos</p>
        ) : (
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-800 dark:text-slate-200">
            {objetivosEspecificos.map((o) => (
              <li key={o.id}>
                <span className="flex items-start gap-1">
                  <TextoEditable texto={o.texto} vacio="Sin texto" etiqueta="el objetivo" operacion={(texto) => ({ op: "cambiarObjetivo", id: o.id, texto })} className="min-w-0 flex-1" />
                  <BotonQuitar id={o.id} que={`el objetivo "${o.texto}"`} aviso="Sus productos quedan sin objetivo." />
                </span>
                <span className={`block ${DETALLE}`}>
                  <EditorVinculos
                    etiqueta="Causas directas que atiende"
                    multiple
                    opciones={directas}
                    seleccion={o.causaIds}
                    operacion={(causaIds) => ({ op: "cambiarObjetivo", id: o.id, causaIds })}
                    resumen={o.causaIds.length > 0 ? `Atiende ${o.causaIds.map((id) => `"${textoCausa.get(id) ?? id}"`).join(", ")}` : "Sin causa vinculada"}
                  />
                </span>
              </li>
            ))}
          </ol>
        )}
        <Seguimiento titulo="Indicadores del objetivo general" mide="objetivo" indicadores={modelo.identificacion.indicadoresObjetivo ?? []} />
        <AgregarTexto etiqueta="Agregar objetivo específico" operacion={(texto) => ({ op: "agregarObjetivo", texto, causaIds: [] })} />
      </div>

      <div className="space-y-1">
        <p className={SUBTITULO}>Población</p>
        <p className="text-sm text-slate-800 dark:text-slate-200">
          <TextoEditable texto={poblacion.descripcion} vacio="Sin describir" etiqueta="la descripción de la población" operacion={(texto) => ({ op: "texto", campo: "poblacion", texto })} />
        </p>
        <CifraModelo etiqueta="Afectada" ruta={{ dato: "poblacion_afectada" }} dato={poblacion.afectada} formato={{ tipo: "numero", sufijo: "personas" }} />
        <CifraModelo etiqueta="Objetivo" ruta={{ dato: "poblacion_objetivo" }} dato={poblacion.objetivo} formato={{ tipo: "numero", sufijo: "personas" }} />
        {poblacion.caracteristicas.length > 0 && (
          <ul className="space-y-1.5 pt-1">
            {poblacion.caracteristicas.map((c) => (
              <li key={c.id} className="text-sm text-slate-800 dark:text-slate-200">
                <span className="flex items-start gap-1">
                  <TextoEditable
                    texto={c.categoria}
                    vacio="Sin nombre"
                    etiqueta="la característica"
                    operacion={(categoria) => ({ op: "cambiarCaracteristica", id: c.id, categoria })}
                    className="min-w-0 flex-1"
                  />
                  <BotonQuitar id={c.id} que={`la característica "${c.categoria}"`} />
                </span>
                <CifraModelo etiqueta="Personas" ruta={{ dato: "caracteristica", id: c.id }} dato={c.valor} formato={{ tipo: "numero", sufijo: "personas" }} />
              </li>
            ))}
          </ul>
        )}
        <AgregarTexto etiqueta="Agregar característica de la población" operacion={(categoria) => ({ op: "agregarCaracteristica", categoria })} />
      </div>

      <div className="space-y-1">
        <p className={SUBTITULO}>Alineación</p>
        {alineacion.length === 0 ? (
          <p className={VACIO}>Sin instrumentos de planeación</p>
        ) : (
          <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-200">
            {alineacion.map((a) => (
              <li key={a.id} className="flex items-start gap-1">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">
                    <SelectorSimple
                      etiqueta="Instrumento"
                      valor={a.instrumento}
                      opciones={Object.entries(INSTRUMENTOS).map(([valor, texto]) => ({ valor, texto }))}
                      operacion={(instrumento) => ({ op: "cambiarAlineacion", id: a.id, instrumento: instrumento as keyof typeof INSTRUMENTOS })}
                    />
                    .
                  </span>{" "}
                  <TextoEditable texto={a.programa} vacio="Sin programa" etiqueta="el programa" operacion={(programa) => ({ op: "cambiarAlineacion", id: a.id, programa })} />
                </span>
                <BotonQuitar id={a.id} que="esta alineación" />
              </li>
            ))}
          </ul>
        )}
        <AgregarTexto etiqueta="Agregar alineación" operacion={(programa) => ({ op: "agregarAlineacion", instrumento: "municipal", programa, meta: null })} />
      </div>
    </div>
  );
}

/** Los indicadores del objetivo general o los de gestión, con su meta y su fuente de verificación. */
export function Seguimiento({ titulo, mide, indicadores }: { titulo: string; mide: "objetivo" | "gestion"; indicadores: IndicadorSeguimientoMga[] }) {
  return (
    <div className="space-y-1">
      <p className={SUBTITULO}>{titulo}</p>
      {indicadores.length === 0 ? (
        <p className={VACIO}>Sin indicadores</p>
      ) : (
        <ul className="space-y-2">
          {indicadores.map((i) => (
            <li key={i.id} className="text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <TextoEditable texto={i.nombre} vacio="Sin nombre" etiqueta="el nombre del indicador" operacion={(nombre) => ({ op: "cambiarSeguimiento", id: i.id, nombre })} className="min-w-0 flex-1" />
                <BotonQuitar id={i.id} que={`el indicador "${i.nombre}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                {mide === "gestion" && (
                  <TextoEditable
                    texto={i.codigoDnp ?? ""}
                    prefijo="Código"
                    vacio="Sin código"
                    etiqueta="el código del indicador"
                    operacion={(codigo) => ({ op: "cambiarSeguimiento", id: i.id, codigoDnp: codigo.trim() || null })}
                  />
                )}
                <TextoEditable
                  texto={i.unidad ?? ""}
                  prefijo="Unidad"
                  vacio="Sin unidad"
                  etiqueta="la unidad del indicador"
                  operacion={(unidad) => ({ op: "cambiarSeguimiento", id: i.id, unidad: unidad.trim() || null })}
                />
                <TextoEditable
                  texto={i.verificacion}
                  prefijo="Se verifica con"
                  vacio="Sin fuente de verificación"
                  etiqueta="la fuente de verificación"
                  operacion={(verificacion) => ({ op: "cambiarSeguimiento", id: i.id, verificacion })}
                />
              </span>
              <CifraModelo etiqueta="Meta" ruta={{ dato: "meta_seguimiento", id: i.id }} dato={i.meta} formato={{ tipo: "numero", sufijo: i.unidad ?? undefined }} />
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto
        etiqueta={mide === "objetivo" ? "Agregar indicador del objetivo general" : "Agregar indicador de gestión"}
        operacion={(nombre) => ({ op: "agregarSeguimiento", mide, nombre, codigoDnp: null, unidad: null, verificacion: "" })}
      />
    </div>
  );
}

function Participantes({ participantes }: { participantes: ParticipanteMga[] }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Participantes</h3>
      {participantes.length === 0 ? (
        <p className={VACIO}>Sin participantes. La MGA pide el interés y la contribución de cada uno.</p>
      ) : (
        <ul className="space-y-3">
          {participantes.map((p) => (
            <li key={p.id} className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              <span className="flex items-start gap-1">
                <TextoEditable texto={p.entidad} vacio="Sin entidad" etiqueta="la entidad" operacion={(entidad) => ({ op: "cambiarParticipante", id: p.id, entidad })} className="min-w-0 flex-1 font-medium" />
                <BotonQuitar id={p.id} que={`el participante "${p.entidad}"`} />
              </span>
              <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                <SelectorSimple
                  etiqueta="Actor"
                  valor={p.actor}
                  opciones={ACTORES.map((a) => ({ valor: a, texto: a }))}
                  operacion={(actor) => ({ op: "cambiarParticipante", id: p.id, actor: actor as (typeof ACTORES)[number] })}
                />
                <SelectorSimple
                  etiqueta="Posición"
                  valor={p.posicion}
                  opciones={Object.entries(POSICIONES).map(([valor, texto]) => ({ valor, texto }))}
                  operacion={(posicion) => ({ op: "cambiarParticipante", id: p.id, posicion: posicion as ParticipanteMga["posicion"] })}
                />
              </span>
              <span className={`block ${DETALLE}`}>
                <TextoEditable texto={p.interes} prefijo="Interés:" vacio="Sin interés" etiqueta="el interés" operacion={(interes) => ({ op: "cambiarParticipante", id: p.id, interes })} />
              </span>
              <span className={`block ${DETALLE}`}>
                <TextoEditable
                  texto={p.contribucion}
                  prefijo="Contribución:"
                  vacio="Sin contribución"
                  etiqueta="la contribución"
                  operacion={(contribucion) => ({ op: "cambiarParticipante", id: p.id, contribucion })}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <AgregarTexto
        etiqueta="Agregar participante"
        operacion={(entidad) => ({ op: "agregarParticipante", actor: "Otro", entidad, posicion: "cooperante", interes: "", contribucion: "" })}
      />
    </div>
  );
}

function Arbol({ titulo, arbol, nodos }: { titulo: string; arbol: "causas" | "efectos"; nodos: NodoArbolMga[] }) {
  const directos = nodos.filter((n) => n.padreId === null);
  const singular = arbol === "causas" ? "causa" : "efecto";
  const articulo = arbol === "causas" ? "la causa" : "el efecto";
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
              <li key={d.id} className="group/fila">
                <span className="flex items-start gap-1">
                  <TextoEditable texto={d.texto} vacio="Sin texto" etiqueta={articulo} operacion={(texto) => ({ op: "cambiarNodo", id: d.id, texto })} className="min-w-0 flex-1" />
                  <BotonQuitar id={d.id} que={`${articulo} "${d.texto}"`} aviso={hijos.length > 0 ? "Se lleva sus indirectas." : undefined} />
                </span>
                <ul className="mt-1 list-[circle] space-y-0.5 pl-5 text-slate-600 dark:text-slate-300">
                  {hijos.map((h) => (
                    <li key={h.id}>
                      <span className="flex items-start gap-1">
                        <TextoEditable texto={h.texto} vacio="Sin texto" etiqueta={articulo} operacion={(texto) => ({ op: "cambiarNodo", id: h.id, texto })} className="min-w-0 flex-1" />
                        <BotonQuitar id={h.id} que={`${articulo} "${h.texto}"`} />
                      </span>
                    </li>
                  ))}
                  <li className="list-none">
                    <AgregarTexto
                      alPasar
                      etiqueta={arbol === "causas" ? "Agregar causa indirecta" : "Agregar efecto indirecto"}
                      operacion={(texto) => ({ op: "agregarNodo", arbol, texto, padreId: d.id })}
                    />
                  </li>
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      <AgregarTexto etiqueta={`Agregar ${singular} ${arbol === "causas" ? "directa" : "directo"}`} operacion={(texto) => ({ op: "agregarNodo", arbol, texto, padreId: null })} />
    </div>
  );
}

/** Las coordenadas que escribió una persona, "5.297, -75.883", también con coma decimal. Null borra. Undefined si no se entienden. */
function leerCoordenadas(texto: string): { latitud: number; longitud: number } | null | undefined {
  if (!texto.trim()) return null;
  const numeros = texto.match(/-?\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", ".")));
  return numeros?.length === 2 ? { latitud: numeros[0], longitud: numeros[1] } : undefined;
}

function Coordenadas({ sitio }: { sitio: SitioMga }) {
  return (
    <TextoEditable
      texto={sitio.coordenadas?.join(", ") ?? ""}
      prefijo="Coordenadas"
      vacio="Sin coordenadas"
      etiqueta="las coordenadas: latitud, longitud"
      operacion={(texto) => {
        const coordenadas = leerCoordenadas(texto);
        return coordenadas === undefined ? null : { op: "cambiarSitio", id: sitio.id, coordenadas };
      }}
    />
  );
}

function Sitios({ modelo, municipios }: { modelo: ModeloMga; municipios: string[] }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sitios de intervención</h3>
      {modelo.sitios.length === 0 ? (
        <p className={VACIO}>Sin sitios. Salen de los municipios del proyecto.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {modelo.sitios.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <span className="flex items-start gap-1 text-sm text-slate-800 dark:text-slate-200">
                <span>
                  <TextoEditable texto={s.nombre} vacio="Sin nombre" etiqueta="el nombre del sitio" operacion={(nombre) => ({ op: "cambiarSitio", id: s.id, nombre })} />
                  {s.nombre !== s.municipio && <span className="text-slate-500 dark:text-slate-400">, {s.municipio}</span>}
                  <span className={`ml-2 inline-flex flex-wrap gap-x-3 ${DETALLE}`}>
                    <Coordenadas sitio={s} />
                    <TextoEditable
                      texto={s.codigoOficial ?? ""}
                      prefijo="Código"
                      vacio="Sin código oficial"
                      etiqueta="el código oficial del sitio"
                      operacion={(codigo) => ({ op: "cambiarSitio", id: s.id, codigoOficial: codigo.trim() || null })}
                    />
                  </span>
                </span>
                <BotonQuitar id={s.id} que={`el sitio ${s.nombre}`} aviso="Sale de los productos que van a él." />
              </span>
              <CifraModelo etiqueta="Beneficiarios" ruta={{ dato: "beneficiarios", id: s.id }} dato={s.beneficiarios} formato={{ tipo: "numero", sufijo: "personas" }} />
            </li>
          ))}
        </ul>
      )}
      <AgregarSitio municipios={municipios} />
    </div>
  );
}

function CadenaValor({ modelo, componentes, costos }: { modelo: ModeloMga; componentes: { id: string; nombre: string }[]; costos: CostosCadena | null }) {
  const { productos } = modelo.preparacion;
  const objetivos = modelo.identificacion.objetivosEspecificos.map((o) => ({ id: o.id, texto: o.texto }));
  const sitios = modelo.sitios.map((s) => ({ id: s.id, texto: s.nombre === s.municipio ? s.nombre : `${s.nombre}, ${s.municipio}` }));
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
                  <Producto key={p.id} producto={p} objetivos={objetivos} sitios={sitios} componentes={componentes} costos={costos} />
                ))}
              </ul>
            )}
          </div>
        ))
      )}
      {costos && productos.length > 0 && (
        <div className="space-y-1 text-sm">
          <p className="font-medium text-slate-900 tabular-nums dark:text-slate-100">Total del proyecto: {enPesos(costos.total)}</p>
          {costos.sinUbicar.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <CircleAlert size={14} className="mt-px shrink-0" />
              Los productos no suman el total: {costos.sinUbicar.join(", ")}.
            </p>
          )}
        </div>
      )}
      <AgregarTexto
        etiqueta="Agregar producto"
        operacion={(nombre) => ({ op: "agregarProducto", nombre, objetivoId: null, codigoDnp: null, unidad: null, sitioIds: [], componenteId: null })}
      />
    </div>
  );
}

function Producto({
  producto,
  objetivos,
  sitios,
  componentes,
  costos,
}: {
  producto: ProductoMga;
  objetivos: { id: string; texto: string }[];
  sitios: { id: string; texto: string }[];
  componentes: { id: string; nombre: string }[];
  costos: CostosCadena | null;
}) {
  const costo = costos?.productos[producto.id];
  const nombreSitio = new Map(sitios.map((s) => [s.id, s.texto]));
  const objetivo = objetivos.find((o) => o.id === producto.objetivoId);
  return (
    <li className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
      <p className="flex items-start gap-1 text-sm font-medium text-slate-900 dark:text-slate-100">
        <TextoEditable texto={producto.nombre} vacio="Sin nombre" etiqueta="el nombre del producto" operacion={(nombre) => ({ op: "cambiarProducto", id: producto.id, nombre })} className="min-w-0 flex-1" />
        <BotonQuitar id={producto.id} que={`el producto "${producto.nombre}"`} aviso="Se lleva sus indicadores y actividades." />
      </p>
      <p className={`mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 ${DETALLE}`}>
        <CodigoDnp codigo={producto.codigoDnp} operacion={(codigoDnp) => ({ op: "cambiarProducto", id: producto.id, codigoDnp })} />
        <EditorVinculos
          etiqueta="Objetivo específico que atiende"
          multiple={false}
          opciones={objetivos}
          seleccion={producto.objetivoId ? [producto.objetivoId] : []}
          operacion={([objetivoId]) => ({ op: "cambiarProducto", id: producto.id, objetivoId: objetivoId ?? null })}
          resumen={objetivo ? "Objetivo atado" : "Sin objetivo"}
        />
        <TextoEditable
          texto={producto.unidad ?? ""}
          prefijo="Unidad"
          vacio="Sin unidad"
          etiqueta="la unidad del producto"
          operacion={(unidad) => ({ op: "cambiarProducto", id: producto.id, unidad: unidad.trim() || null })}
        />
        <SelectorSimple
          etiqueta="Componente del presupuesto que lo costea"
          valor={producto.componenteId ?? ""}
          opciones={[{ valor: "", texto: "Sin componente del presupuesto" }, ...componentes.map((c) => ({ valor: c.id, texto: `Costeado en ${c.nombre}` }))]}
          operacion={(componenteId) => ({ op: "cambiarProducto", id: producto.id, componenteId: componenteId || null })}
        />
        <EditorVinculos
          etiqueta="Sitios donde se entrega"
          multiple
          opciones={sitios}
          seleccion={producto.sitioIds}
          operacion={(sitioIds) => ({ op: "cambiarProducto", id: producto.id, sitioIds })}
          resumen={producto.sitioIds.length > 0 ? `En ${producto.sitioIds.map((id) => nombreSitio.get(id) ?? id).join(", ")}` : "Sin sitio"}
        />
        {costos && (
          <SelectorSimple
            etiqueta="Si es el producto principal, el que lleva los costos transversales"
            valor={costos.principalId === producto.id ? "principal" : ""}
            opciones={
              costos.principalId === producto.id
                ? [{ valor: "principal", texto: "Producto principal" }, ...(producto.principal ? [{ valor: "", texto: "Elegir por costo" }] : [])]
                : [{ valor: "", texto: "Producto secundario" }, { valor: "principal", texto: "Hacer principal" }]
            }
            operacion={(valor) => ({ op: "cambiarProducto", id: producto.id, principal: valor === "principal" })}
          />
        )}
        {costo && <span className="tabular-nums">Costo: {enPesos(costo.costo)}</span>}
      </p>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <p className={SUBTITULO}>Indicadores</p>
          {producto.indicadores.length === 0 ? (
            <p className={VACIO}>Sin indicadores</p>
          ) : (
            <ul className="space-y-2">
              {producto.indicadores.map((i) => (
                <li key={i.id} className="text-sm text-slate-800 dark:text-slate-200">
                  <span className="flex items-start gap-1">
                    <TextoEditable texto={i.nombre} vacio="Sin nombre" etiqueta="el nombre del indicador" operacion={(nombre) => ({ op: "cambiarIndicador", id: i.id, nombre })} className="min-w-0 flex-1" />
                    <BotonQuitar id={i.id} que={`el indicador "${i.nombre}"`} />
                  </span>
                  <span className={`flex flex-wrap gap-x-3 ${DETALLE}`}>
                    <CodigoDnp
                      codigo={i.codigoDnp}
                      codigoProducto={producto.codigoDnp}
                      operacion={(codigoDnp, nombre) => ({ op: "cambiarIndicador", id: i.id, codigoDnp, ...(nombre && !i.nombre.trim() ? { nombre } : {}) })}
                    />
                    <TextoEditable
                      texto={i.unidad ?? ""}
                      prefijo="Unidad"
                      vacio="Sin unidad"
                      etiqueta="la unidad del indicador"
                      operacion={(unidad) => ({ op: "cambiarIndicador", id: i.id, unidad: unidad.trim() || null })}
                    />
                  </span>
                  <CifraModelo etiqueta="Meta" ruta={{ dato: "meta", id: i.id }} dato={i.meta} formato={{ tipo: "numero", sufijo: i.unidad ?? undefined }} />
                </li>
              ))}
            </ul>
          )}
          <AgregarTexto etiqueta="Agregar indicador" operacion={(nombre) => ({ op: "agregarIndicador", productoId: producto.id, nombre, codigoDnp: null, unidad: null })} />
        </div>
        <div className="space-y-1">
          <p className={SUBTITULO}>Actividades</p>
          {producto.actividades.length === 0 ? (
            <p className={VACIO}>Sin actividades</p>
          ) : (
            <ul className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
              {producto.actividades.map((a) => (
                <li key={a.id} className="flex items-start gap-1">
                  <span className="min-w-0 flex-1">
                    <TextoEditable texto={a.nombre} vacio="Sin nombre" etiqueta="la actividad" operacion={(nombre) => ({ op: "cambiarActividad", id: a.id, nombre })} />{" "}
                    <span className={DETALLE}>
                      <SelectorSimple
                        etiqueta="Etapa"
                        valor={a.etapa}
                        opciones={Object.entries(ETAPAS).map(([valor, texto]) => ({ valor, texto }))}
                        operacion={(etapa) => ({ op: "cambiarActividad", id: a.id, etapa: etapa as keyof typeof ETAPAS })}
                      />
                    </span>
                  </span>
                  <BotonQuitar id={a.id} que={`la actividad "${a.nombre}"`} />
                </li>
              ))}
            </ul>
          )}
          {costo && costo.transversales.length > 0 && (
            <div className="space-y-0.5 pt-1">
              <p className={DETALLE}>Costos que agrega el presupuesto</p>
              <ul className="space-y-0.5 text-sm text-slate-800 dark:text-slate-200">
                {costo.transversales.map((t) => (
                  <li key={t.clave} className="flex justify-between gap-3">
                    <span className="min-w-0">{t.nombre}</span>
                    <span className="shrink-0 tabular-nums">{enPesos(t.costo)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <AgregarTexto etiqueta="Agregar actividad" operacion={(nombre) => ({ op: "agregarActividad", productoId: producto.id, nombre, etapa: "inversion" })} />
        </div>
      </div>
    </li>
  );
}
