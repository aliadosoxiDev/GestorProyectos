import type { ComponentePresupuesto, Cronograma, EquipoCosteado, FuenteCifra, PartidaPresupuesto, Presupuesto } from "@/db/schema";

/**
 * Al volver a armar el presupuesto (por ejemplo, después de subir una
 * cotización), Hugo propone uno nuevo y reemplaza lo que él mismo había
 * calculado. Lo que escribió el equipo se queda: cada cifra con origen
 * `equipo` del presupuesto anterior pasa al nuevo, y un ítem o una persona
 * que el equipo tocó y Hugo ya no propone vuelve a su lugar. Se cruzan por id.
 */
export function conservarEdicionesDelEquipo(anterior: Presupuesto, nuevo: Presupuesto): Presupuesto {
  const quitadas = anterior.quitadas ?? [];
  return {
    ...nuevo,
    componentes: sinQuitadas(conservarComponentes(anterior.componentes, nuevo.componentes), quitadas),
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

/** El ítem nuevo con el precio o la cantidad que puso el equipo. */
function conservarPartida(anterior: PartidaPresupuesto, nueva: PartidaPresupuesto): PartidaPresupuesto {
  const precio = delEquipo(anterior.fuentePrecio)
    ? {
        valorUnitario: anterior.valorUnitario,
        aplicaIva: anterior.aplicaIva,
        llevaAiu: anterior.llevaAiu,
        flete: anterior.flete,
        fuentePrecio: anterior.fuentePrecio,
        proveedor: anterior.proveedor,
        cotizaciones: anterior.cotizaciones,
      }
    : {};
  const cantidad = delEquipo(anterior.fuenteCantidad)
    ? { cantidad: anterior.cantidad, cantidadEstimada: anterior.cantidadEstimada, fuenteCantidad: anterior.fuenteCantidad }
    : {};
  return { ...nueva, ...precio, ...cantidad, ...(anterior.distribucion ? { distribucion: anterior.distribucion } : {}) };
}

function conservarComponentes(anteriores: ComponentePresupuesto[], nuevos: ComponentePresupuesto[]): ComponentePresupuesto[] {
  const tocadas = new Map(anteriores.flatMap((c) => c.partidas.filter(partidaTocada).map((p) => [p.id, { componente: c, partida: p }] as const)));
  if (tocadas.size === 0) return nuevos;

  const vistas = new Set<string>();
  const componentes = nuevos.map((c) => ({
    ...c,
    partidas: c.partidas.map((p) => {
      const anterior = tocadas.get(p.id);
      if (!anterior) return p;
      vistas.add(p.id);
      return conservarPartida(anterior.partida, p);
    }),
  }));

  // Los ítems del equipo que Hugo ya no propone vuelven a su componente, o al anterior completo si tampoco está.
  for (const [partidaId, { componente, partida }] of tocadas) {
    if (vistas.has(partidaId)) continue;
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
