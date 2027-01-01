import type { ComponentePresupuesto, Cronograma, EquipoCosteado, FuenteCifra, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { componenteDelAlcance, escritaAntes, ponerCantidadesDelAlcance, type AlcancePresupuesto } from "./alcance-presupuesto";

/**
 * Al volver a armar el presupuesto (por ejemplo, después de subir una
 * cotización), Hugo propone uno nuevo y reemplaza lo que él mismo había
 * calculado. Lo que escribió el equipo se queda: cada cifra con origen
 * `equipo` del presupuesto anterior pasa al nuevo, y un ítem o una persona
 * que el equipo tocó y Hugo ya no propone vuelve a su lugar. Se cruzan por id.
 *
 * La excepción son las cantidades que salen del alcance: si el equipo cambió
 * el alcance después de escribir la suya, va la del alcance y la suya queda al
 * lado para recuperarla.
 */
export function conservarEdicionesDelEquipo(anterior: Presupuesto, nuevo: Presupuesto, alcance: AlcancePresupuesto | null = null): Presupuesto {
  const quitadas = anterior.quitadas ?? [];
  return {
    ...nuevo,
    componentes: sinQuitadas(conservarComponentes(anterior.componentes, nuevo.componentes, alcance), quitadas),
    ...(delEquipo(anterior.aiu?.fuente) ? { aiu: anterior.aiu } : {}),
    gerencia: conservarEquipo(anterior.gerencia, nuevo.gerencia),
    interventoria: conservarEquipo(anterior.interventoria, nuevo.interventoria),
    polizas: delEquipo(anterior.polizas?.fuente) ? anterior.polizas : nuevo.polizas,
    encargoFiduciario: delEquipo(anterior.encargoFiduciario?.fuente) ? anterior.encargoFiduciario : nuevo.encargoFiduciario,
    ...(delEquipo(anterior.fuenteContingente)
      ? { porcentajeContingente: anterior.porcentajeContingente, fuenteContingente: anterior.fuenteContingente }
      : {}),
    ...(quitadas.length > 0 ? { quitadas } : {}),
  };
}

/** Dos conceptos son el mismo ítem aunque cambien mayúsculas, espacios o la forma de las tildes. */
export const normalizarConcepto = (t: string) => t.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

type Quitada = NonNullable<Presupuesto["quitadas"]>[number];

/**
 * Si un ítem es uno que el equipo quitó: por id, o por concepto dentro del
 * mismo componente. Las quitadas de antes de guardar el componente se
 * reconocen por concepto en cualquiera.
 */
export const esQuitada = (q: Quitada, componenteId: string, partida: { id: string; concepto: string }) =>
  q.id === partida.id ||
  ((q.componenteId === undefined || q.componenteId === componenteId) && normalizarConcepto(q.concepto) === normalizarConcepto(partida.concepto));

/**
 * Lo que el equipo quitó no vuelve, aunque Hugo lo proponga con otro id. Un
 * ítem que el equipo tocó no se filtra nunca: si quitó "Transporte" de un
 * componente, el "Transporte" que corrigió en otro se queda.
 */
function sinQuitadas(componentes: ComponentePresupuesto[], quitadas: Quitada[]): ComponentePresupuesto[] {
  if (quitadas.length === 0) return componentes;
  return componentes.map((c) => ({
    ...c,
    partidas: c.partidas.filter((p) => partidaTocada(p) || !quitadas.some((q) => esQuitada(q, c.id, p))),
  }));
}

const delEquipo = (fuente: FuenteCifra | null | undefined) => fuente?.origen === "equipo";

const partidaTocada = (p: PartidaPresupuesto) => !!p.distribucion?.length || delEquipo(p.fuentePrecio) || delEquipo(p.fuenteCantidad);

/** La cantidad del equipo que cede ante la del alcance, o la que ya había cedido. */
function desplazada(anterior: PartidaPresupuesto, nueva: PartidaPresupuesto, alcance: AlcancePresupuesto | null): PartidaPresupuesto["cantidadDesplazada"] {
  if (nueva.fuenteCantidad?.origen !== "alcance") return undefined;
  const cambioEn = componenteDelAlcance(alcance, nueva.componenteAlcance)?.cambioEn;
  const { fuenteCantidad: fuente, cantidad, distribucion } = anterior;
  const suya =
    fuente && delEquipo(fuente) ? (cambioEn && escritaAntes(fuente, cambioEn) ? { cantidad, fuente, ...(distribucion && { distribucion }) } : undefined) : anterior.cantidadDesplazada;
  return suya && suya.cantidad !== nueva.cantidad ? suya : undefined;
}

/** El ítem nuevo con el precio o la cantidad que puso el equipo. */
function conservarPartida(anterior: PartidaPresupuesto, nueva: PartidaPresupuesto, alcance: AlcancePresupuesto | null): PartidaPresupuesto {
  const cedida = desplazada(anterior, nueva, alcance);
  const precio = delEquipo(anterior.fuentePrecio)
    ? {
        valorUnitario: anterior.valorUnitario,
        aplicaIva: anterior.aplicaIva,
        llevaAiu: anterior.llevaAiu,
        flete: anterior.flete,
        fuenteFlete: anterior.fuenteFlete,
        fuentePrecio: anterior.fuentePrecio,
        proveedor: anterior.proveedor,
        cotizaciones: anterior.cotizaciones,
      }
    : {};
  const cantidad = !cedida && delEquipo(anterior.fuenteCantidad)
    ? { cantidad: anterior.cantidad, cantidadEstimada: anterior.cantidadEstimada, fuenteCantidad: anterior.fuenteCantidad }
    : {};
  const queda = { ...nueva, ...precio, ...cantidad };
  // Un reparto por sitios que ya no suma la cantidad del alcance no sirve.
  const reparto = anterior.distribucion;
  const sirve = reparto && (queda.fuenteCantidad?.origen !== "alcance" || reparto.reduce((s, d) => s + d.cantidad, 0) === queda.cantidad);
  return { ...queda, ...(sirve && { distribucion: reparto }), ...(cedida && { cantidadDesplazada: cedida }) };
}

function conservarComponentes(anteriores: ComponentePresupuesto[], nuevos: ComponentePresupuesto[], alcance: AlcancePresupuesto | null): ComponentePresupuesto[] {
  const tocadas = new Map(anteriores.flatMap((c) => c.partidas.filter((p) => partidaTocada(p) || p.cantidadDesplazada).map((p) => [p.id, { componente: c, partida: p }] as const)));
  if (tocadas.size === 0) return nuevos;

  const vistas = new Set<string>();
  const componentes = nuevos.map((c) => ({
    ...c,
    partidas: c.partidas.map((p) => {
      const anterior = tocadas.get(p.id);
      if (!anterior) return p;
      vistas.add(p.id);
      return conservarPartida(anterior.partida, p, alcance);
    }),
  }));

  // Los ítems del equipo que Hugo ya no propone vuelven a su componente, o al anterior completo si tampoco está.
  const contados = new Set(nuevos.flatMap((c) => c.partidas.flatMap((p) => p.componenteAlcance ?? [])));
  for (const [partidaId, { componente, partida: suya }] of tocadas) {
    if (vistas.has(partidaId) || !partidaTocada(suya)) continue;
    // Si otro ítem ya cuenta ese componente del alcance, no se sabe cuánto va en este: se queda como estaba.
    const [conAlcance] = suya.componenteAlcance && !contados.has(suya.componenteAlcance) ? ponerCantidadesDelAlcance([{ ...componente, partidas: [suya] }], alcance) : [];
    const partida = conAlcance ? conservarPartida(suya, conAlcance.partidas[0], alcance) : suya;
    const destino = componentes.find((c) => c.id === componente.id);
    if (destino) destino.partidas.push(partida);
    else componentes.push({ id: componente.id, nombre: componente.nombre, partidas: [partida] });
  }
  return componentes;
}

function conservarEquipo(anterior: EquipoCosteado | null, nuevo: EquipoCosteado | null): EquipoCosteado | null {
  if (!anterior) return nuevo;
  const tocados = anterior.integrantes.filter((i) => delEquipo(i.fuente));
  const generales = delEquipo(anterior.fuente);
  if (tocados.length === 0 && !generales) return nuevo;
  // Si Hugo lo quitó pero el equipo lo había trabajado, se queda el anterior.
  if (!nuevo) return anterior;

  const porId = new Map(tocados.map((i) => [i.id, i]));
  const integrantes = nuevo.integrantes.map((i) => porId.get(i.id) ?? i);
  const presentes = new Set(nuevo.integrantes.map((i) => i.id));
  integrantes.push(...tocados.filter((i) => !presentes.has(i.id)));

  const base = generales
    ? {
        ...nuevo,
        factorMultiplicador: anterior.factorMultiplicador,
        logisticos: anterior.logisticos,
        porcentajeAdministracion: anterior.porcentajeAdministracion,
        porcentajeUtilidad: anterior.porcentajeUtilidad,
        fuente: anterior.fuente,
      }
    : nuevo;
  return { ...base, integrantes };
}

/**
 * Igual para el cronograma: una actividad que el equipo editó o agregó se
 * queda como la dejó, en su lugar si Hugo la sigue proponiendo y al final de
 * su sección si no. Las demás son las nuevas de Hugo.
 */
export function conservarCronogramaDelEquipo(anterior: Cronograma | null, nuevo: Cronograma): Cronograma {
  const delEquipoPorId = new Map((anterior?.actividades ?? []).filter((a) => delEquipo(a.fuente)).map((a) => [a.id, a]));
  if (delEquipoPorId.size === 0) return nuevo;

  const actividades = nuevo.actividades.map((a) => delEquipoPorId.get(a.id) ?? a);
  const presentes = new Set(nuevo.actividades.map((a) => a.id));
  for (const a of delEquipoPorId.values()) {
    if (presentes.has(a.id)) continue;
    const ultimaDeSuEtapa = actividades.findLastIndex((x) => x.etapa === a.etapa);
    if (ultimaDeSuEtapa === -1) actividades.push(a);
    else actividades.splice(ultimaDeSuEtapa + 1, 0, a);
  }
  return { actividades };
}
