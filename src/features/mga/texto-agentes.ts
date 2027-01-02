import type { Dato, IndicadorSeguimientoMga, ModeloMga, Respaldo } from "@/db/schema/modelos-mga";
import { NOMBRE_TIPO_RIESGO } from "./domain/riesgos";
import { medidaEnTexto } from "./domain/alcance-modelo";
import type { ObservacionModelo } from "./domain/coherencia";
import { NOMBRE_FACTOR } from "./domain/localizacion";
import type { CostosCadena } from "./domain/costos-cadena";
import { NOMBRE_METODO, valorTexto, type ValorMagnitud } from "./domain/operaciones";

/**
 * El modelo MGA como lo lee Hugo: cada elemento con su id entre corchetes para
 * que lo pueda cambiar, cada cifra con su respaldo y, al final, lo que dicen
 * las comprobaciones de coherencia. Con `costos`, lo que cuesta cada producto y
 * los transversales que lleva el principal.
 */
export function textoModelo(modelo: ModeloMga | null, observaciones: readonly ObservacionModelo[], costos: CostosCadena | null = null): string {
  const cabecera = "=== MODELO MGA ===";
  if (!modelo) return `${cabecera}\nEl proyecto todavía no tiene modelo MGA. Se arma solo al aprobar la idea, o una persona lo arma desde la carpeta MGA.`;
  const { identificacion: ident, sitios, preparacion } = modelo;
  const lineas: string[] = [cabecera];

  lineas.push(`Problema central: ${ident.problema.enunciado || "(sin enunciar)"}`);
  lineas.push(`Magnitud del problema: ${dato(ident.problema.magnitud)}`);
  lineas.push("Causas:", ...arbol(ident.causas));
  lineas.push("Efectos:", ...arbol(ident.efectos));
  lineas.push(`Población: ${ident.poblacion.descripcion || "(sin describir)"}`);
  lineas.push(`- Afectada: ${dato(ident.poblacion.afectada)}`, `- Objetivo: ${dato(ident.poblacion.objetivo)}`);
  lineas.push("- Características de la población objetivo:");
  if (ident.poblacion.caracteristicas.length === 0) lineas.push("  - (ninguna)");
  for (const c of ident.poblacion.caracteristicas) lineas.push(`  - [${c.id}] ${c.categoria}: ${dato(c.valor)}`);
  lineas.push("Participantes:");
  if (ident.participantes.length === 0) lineas.push("- (ninguno)");
  for (const p of ident.participantes) {
    lineas.push(`- [${p.id}] ${p.entidad} (${p.actor}, ${p.posicion}). Interés: ${p.interes || "(sin interés)"}. Contribución: ${p.contribucion || "(sin contribución)"}`);
  }
  lineas.push(`Objetivo general: ${ident.objetivoGeneral || "(sin objetivo general)"}`);
  lineas.push("Indicadores del objetivo general:", ...textoSeguimiento(ident.indicadoresObjetivo));
  lineas.push("Objetivos específicos:");
  if (ident.objetivosEspecificos.length === 0) lineas.push("- (ninguno)");
  for (const o of ident.objetivosEspecificos) {
    lineas.push(`- [${o.id}] ${o.texto}. Atiende: ${o.causaIds.length > 0 ? o.causaIds.map((c) => `[${c}]`).join(", ") : "ninguna causa"}`);
  }
  lineas.push("Alineación:");
  if (ident.alineacion.length === 0) lineas.push("- (ninguna)");
  for (const a of ident.alineacion) lineas.push(`- [${a.id}] ${a.instrumento}: ${a.programa}${a.meta ? `. Meta: ${a.meta}` : ""}`);

  lineas.push("Sitios de intervención:");
  if (sitios.length === 0) lineas.push("- (ninguno)");
  for (const s of sitios) {
    lineas.push(`- [${s.id}] ${s.nombre} (${s.municipio}${s.codigoOficial ? `, código ${s.codigoOficial}` : ""}${s.coordenadas ? `, coordenadas ${s.coordenadas.join(", ")}` : ", sin coordenadas"}). Beneficiarios: ${dato(s.beneficiarios)}`);
  }

  lineas.push("Cadena de valor:");
  if (preparacion.productos.length === 0) lineas.push("- (sin productos)");
  for (const p of preparacion.productos) {
    lineas.push(
      `- Producto [${p.id}] ${p.nombre}. Objetivo: ${p.objetivoId ? `[${p.objetivoId}]` : "ninguno"}. Código DNP: ${p.codigoDnp ?? "sin código"}. Unidad: ${p.unidad ?? "sin unidad"}. Sitios: ${
        p.sitioIds.length > 0 ? p.sitioIds.map((s) => `[${s}]`).join(", ") : "ninguno"
      }. Componente del presupuesto: ${p.componenteId ?? "ninguno"}.`,
    );
    for (const i of p.indicadores) {
      lineas.push(`  - Indicador [${i.id}] ${i.nombre}. Código DNP: ${i.codigoDnp ?? "sin código"}. Unidad: ${i.unidad ?? "sin unidad"}. Meta: ${dato(i.meta)}`);
    }
    const costo = costos?.productos[p.id];
    for (const a of p.actividades) {
      const suyo = costo?.actividades.find((c) => c.id === a.id);
      const items = suyo && (suyo.partidaIds.length > 0 ? `. Ejecuta los ítems ${suyo.partidaIds.map((id) => `[${id}]`).join(", ")}: ${enPesos(suyo.costo)}` : ". Sin ítems del presupuesto");
      lineas.push(`  - Actividad [${a.id}] ${a.nombre} (${a.etapa})${items ?? ""}`);
    }
    if (costo && costo.sinRepartir.length > 0) lineas.push(`  - Ítems del presupuesto sin actividad: ${costo.sinRepartir.map((i) => `[${i.id}] ${i.concepto}`).join(", ")}`);
    if (costo) {
      for (const t of costo.transversales) lineas.push(`  - Costo del presupuesto, lo pone el código: ${t.nombre}. ${enPesos(t.costo)}`);
      lineas.push(`  - Costo del producto: ${enPesos(costo.costo)}${costos.principalId === p.id ? ". Es el producto principal: lleva los costos transversales" : ""}`);
    }
  }
  if (costos) {
    lineas.push(`Total de la cadena de valor: ${enPesos(costos.total)}.${costos.sinUbicar.length > 0 ? ` Falta ubicar: ${costos.sinUbicar.join(", ")}.` : ""}`);
    lineas.push("El AIU de la obra lo agrega el código a su producto. La gerencia, la interventoría, las pólizas, la fiducia, el contingente y el gravamen los agrega el código al producto principal: no los agregues como actividades.");
  }

  lineas.push(...textoPreparacion(preparacion));
  lineas.push(...textoProgramacion(modelo));

  lineas.push(
    observaciones.length === 0
      ? "Coherencia: sin observaciones."
      : ["Coherencia (la comprueba el código):", ...observaciones.map((o) => `- [${o.severidad}] ${o.detalle} ${o.sugerencia}`)].join("\n"),
  );
  return lineas.join("\n");
}


const NOMBRE_BENEFICIO = { beneficio: "beneficio", costo_evitado: "costo evitado", ingreso: "ingreso" } as const;

/** Alternativas, necesidades, riesgos, operación y beneficios, con ids y cifras como el resto del modelo. */
function textoPreparacion(prep: ModeloMga["preparacion"]): string[] {
  const lineas: string[] = ["Alternativas:"];
  if (prep.alternativas.length === 0) lineas.push("- (ninguna)");
  for (const a of prep.alternativas) {
    lineas.push(
      `- [${a.id}] ${a.nombre}${a.seleccionada ? " (la del proyecto: su costo sale del presupuesto)" : `. Costo de inversión: ${dato(a.costoInversion)}`}. ${a.descripcion || "(sin descripción)"}${a.motivo ? ` Motivo: ${a.motivo}` : ""}`,
    );
  }

  lineas.push(`Análisis técnico de la alternativa: ${prep.analisisTecnico || "(sin análisis)"}`);
  lineas.push(`Factores de localización: ${prep.factoresLocalizacion?.map((f) => NOMBRE_FACTOR[f]).join(", ") || "(ninguno)"}`);

  lineas.push("Necesidades (oferta y demanda por año, el déficit lo calcula el código):");
  if (prep.necesidades.length === 0) lineas.push("- (ninguna)");
  for (const n of prep.necesidades) {
    lineas.push(`- [${n.id}] ${n.bien}${n.unidad ? `, en ${n.unidad}` : ", sin unidad"}`);
    for (const s of n.serie) {
      const deficit = s.oferta.valor !== null && s.demanda.valor !== null ? `. Déficit: ${(s.demanda.valor - s.oferta.valor).toLocaleString("es-CO")}` : "";
      lineas.push(`  - ${s.anio}: oferta ${dato(s.oferta)}, demanda ${dato(s.demanda)}${deficit}`);
    }
  }

  lineas.push("Riesgos:");
  if (prep.riesgos.length === 0) lineas.push("- (ninguno)");
  for (const r of prep.riesgos) {
    const de = r.nivel === "proposito" ? "objetivo general" : `${r.nivel === "componente" ? "producto" : "actividad"} [${r.refId}]`;
    lineas.push(
      `- [${r.id}] De ${de}. ${NOMBRE_TIPO_RIESGO[r.tipo]}: ${r.descripcion}. Probabilidad ${r.probabilidad}, impacto ${r.impacto}. Efectos: ${r.efectos || "(sin efectos)"}. Mitigación: ${r.mitigacion || "(sin mitigación)"}. Supuesto: ${r.supuesto || "(sin supuesto)"}`,
    );
  }

  lineas.push(
    prep.operacion
      ? `Operación y mantenimiento: ${prep.operacion.responsable}. ${prep.operacion.descripcion || "(sin descripción)"} Costo anual: ${dato(prep.operacion.costoAnual)}`
      : "Operación y mantenimiento: (sin responsable)",
  );

  lineas.push("Beneficios:");
  if (prep.beneficios.length === 0) lineas.push("- (ninguno)");
  for (const b of prep.beneficios) {
    lineas.push(`- [${b.id}] ${NOMBRE_BENEFICIO[b.tipo]}: ${b.descripcion}${b.unidad ? `, en ${b.unidad}` : ", sin unidad"}`);
    for (const s of b.serie) lineas.push(`  - ${s.anio}: cantidad ${dato(s.cantidad)}, valor unitario ${dato(s.valorUnitario)}`);
  }
  return lineas;
}

const NOMBRE_TIPO_FUENTE = { oxi: "obras por impuestos", entidad_territorial: "entidad territorial", otra: "otra" } as const;

/** Cómo se evalúa, las fuentes, la focalización y las metas por vigencia. El flujo y los indicadores los calcula el código aparte. */
function textoProgramacion({ evaluacion: ev, programacion: prog, preparacion }: ModeloMga): string[] {
  const lineas: string[] = [
    `Evaluación económica: método ${ev.metodo ? NOMBRE_METODO[ev.metodo] : "sin fijar"}, año 0 ${ev.anioInicio ?? "sin fijar"}, horizonte ${
      ev.horizonteAnios === null ? "sin fijar" : `${ev.horizonteAnios} años`
    }, parámetros del DNP ${ev.parametros ?? "sin elegir"}.`,
  ];
  lineas.push("Fuentes de financiación (deben sumar el valor total del proyecto):");
  if (prog.fuentes.length === 0) lineas.push("- (ninguna)");
  for (const f of prog.fuentes) lineas.push(`- [${f.id}] ${f.entidad} (${NOMBRE_TIPO_FUENTE[f.tipo]}), vigencia ${f.vigencia}: ${dato(f.valor)}`);
  lineas.push("Focalización:");
  if (prog.focalizacion.length === 0) lineas.push("- (ninguna)");
  for (const f of prog.focalizacion) lineas.push(`- [${f.id}] ${f.categoria}: ${dato(f.beneficiarios)}`);
  lineas.push("Indicadores de gestión:", ...textoSeguimiento(prog.indicadoresGestion));
  const indicadores = new Map(preparacion.productos.flatMap((p) => p.indicadores.map((i) => [i.id, i.nombre])));
  lineas.push("Metas por vigencia:");
  if (prog.metasPorVigencia.length === 0) lineas.push("- (ninguna)");
  for (const m of prog.metasPorVigencia) lineas.push(`- Indicador [${m.indicadorId}] ${indicadores.get(m.indicadorId) ?? ""}, ${m.vigencia}: ${valorTexto(m.meta)}`);
  return lineas;
}

function textoSeguimiento(indicadores: IndicadorSeguimientoMga[] = []): string[] {
  if (indicadores.length === 0) return ["- (ninguno)"];
  return indicadores.map(
    (i) => `- [${i.id}] ${i.nombre}${i.codigoDnp ? `, código ${i.codigoDnp}` : ""}. Unidad: ${i.unidad ?? "sin unidad"}. Meta: ${dato(i.meta)}. Fuente de verificación: ${i.verificacion || "(sin fuente)"}`,
  );
}

const enPesos = (valor: number | null) => (valor === null ? "por confirmar" : `$ ${Math.round(valor).toLocaleString("es-CO")}`);

function arbol(nodos: ModeloMga["identificacion"]["causas"]): string[] {
  const directos = nodos.filter((n) => n.padreId === null);
  if (directos.length === 0) return ["- (ninguno)"];
  return directos.flatMap((d) => [`- [${d.id}] ${d.texto}`, ...nodos.filter((n) => n.padreId === d.id).map((h) => `  - [${h.id}] ${h.texto}`)]);
}

function dato(d: Dato<number> | Dato<ValorMagnitud>): string {
  return `${d.valor === null ? "falta" : valorTexto(d.valor)} (${respaldo(d.respaldo)})`;
}

function respaldo(r: Respaldo): string {
  const cita = (c: { documento: string; pagina: number | null }) => `${c.documento}${c.pagina ? `, pág. ${c.pagina}` : ""}`;
  switch (r.tipo) {
    case "con_fuente":
      return `con fuente: ${cita(r.cita)}`;
    case "confirmado":
      if (r.alcance) return `del alcance que confirmó el equipo: ${medidaEnTexto(r.alcance)}`;
      return r.cita ? `confirmado por el equipo con ${cita(r.cita)}` : "confirmado por el equipo";
    case "sin_respaldo":
      return r.nota ? `sin respaldo, nota: ${r.nota}` : "sin respaldo";
  }
}
