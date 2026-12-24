import type { Dato, ModeloMga, NodoArbolMga, ProductoMga, RiesgoMga } from "@/db/schema/modelos-mga";
import type { CostosCadena } from "@/features/mga/domain/costos-cadena";
import { FACTORES_LOCALIZACION } from "@/features/mga/domain/localizacion";
import { fuenteEnTexto } from "@/features/mga/domain/respaldo";
import { NOMBRE_TIPO_RIESGO } from "@/features/mga/domain/riesgos";

/** Una celda de la plantilla que se escribe con el modelo. Cadena vacía la borra. */
export type CeldaModelo = { hoja: string; celda: string; valor: string };

/** Cuántas causas y efectos directos caben, con dos indirectos cada uno, y cuántos objetivos tiene la cadena de valor. */
const DIRECTOS = 5;
const INDIRECTOS = 2;
const PARTICIPANTES = 8;
const PRODUCTOS_POR_OBJETIVO = 3;
const ACTIVIDADES_POR_PRODUCTO = 4;

/** La hoja Localización: la primera fila de los factores y la de los sitios, que trae tres de ejemplo. */
const PRIMER_FACTOR = 13;
const PRIMER_SITIO = 31;
const SITIOS_DE_EJEMPLO = 3;

/** Las secciones de la hoja Riesgos: la primera fila y cuántas caben. */
const SECCION_PROPOSITO = { primera: 5, filas: 9 };
const SECCIONES_PRODUCTO = [17, 29, 41].map((primera) => ({ primera, filas: 9 }));
const SECCIONES_ACTIVIDAD = [
  { primera: 53, filas: 9 },
  { primera: 65, filas: 8 },
];
const PROBABILIDAD = ["1. Raro", "2. Improbable", "3. Moderado", "4. Probable", "5. Casi seguro"] as const;
const IMPACTO = ["1. Insignificante", "2. Menor", "3. Moderado", "4. Mayor", "5. Catastrófico"] as const;

const POSICIONES = { cooperante: "Cooperante", beneficiario: "Beneficiario", oponente: "Oponente", perjudicado: "Perjudicado" } as const;

const numero = (n: number) => String(n);

/** Las características demográficas de la plantilla (hoja Población, filas 27 a 50), en su orden. */
const CARACTERISTICAS = [
  "Primera infancia 0 a 5 años",
  "Infancia 6 a 11 años",
  "Adolescencia 12 a 18 años",
  "Juventud 14 a 26 años",
  "Adultez 27 a 59 años",
  "Vejez 60 años y más",
  "0 a 14 años",
  "15 a 19 años",
  "20 a 59 años",
  "Mayor de 60 años",
  "Pueblos indígenas",
  "Comunidades Afrocolombianas",
  "Comunidades Raizales",
  "Pueblos Rom",
  "Población Mestiza",
  "Comunidades negras",
  "Comunidades Palenqueras",
  "Masculino",
  "Femenino",
  "Personas en Reincorporación",
  "Personas en Reintegración",
  "Desplazados",
  "Personas con discapacidad",
  "Víctimas de otros hechos diferentes al desplazamiento",
] as const;

/** Minúsculas, sin tildes y sin signos, para cotejar una característica del modelo con un renglón de la plantilla. */
const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** El renglón de la plantilla de una característica del modelo, o null si no hay uno que le corresponda. */
function filaCaracteristica(categoria: string): number | null {
  const buscada = normalizar(categoria);
  if (!buscada) return null;
  const i = CARACTERISTICAS.findIndex((c) => {
    const renglon = normalizar(c);
    return renglon === buscada || renglon.startsWith(`${buscada} `) || buscada.startsWith(`${renglon} `);
  });
  return i === -1 ? null : 27 + i;
}

/** Las causas o los efectos directos, cada uno con sus indirectos, en el orden del modelo. */
function directosConIndirectos(nodos: NodoArbolMga[]) {
  return nodos.filter((n) => n.padreId === null).map((d) => ({ directo: d, indirectos: nodos.filter((n) => n.padreId === d.id) }));
}

/**
 * Las ramas del árbol en la hoja Problemática: cada directo en la columna D,
 * desde la fila `primera`, de dos en dos, y sus indirectos en la columna E de
 * esas dos filas. Las casillas que sobran se borran, para no dejar lo que
 * escribió antes el llenador.
 */
function ramas(nodos: NodoArbolMga[], primera: number): CeldaModelo[] {
  const lista = directosConIndirectos(nodos);
  return Array.from({ length: DIRECTOS }, (_, i) => {
    const fila = primera + 2 * i;
    const rama = lista[i];
    return [
      { hoja: "Problemática", celda: `D${fila}`, valor: rama?.directo.texto ?? "" },
      ...Array.from({ length: INDIRECTOS }, (_, j) => ({ hoja: "Problemática", celda: `E${fila + j}`, valor: rama?.indirectos[j]?.texto ?? "" })),
    ];
  }).flat();
}

/** Un número del modelo y su fuente, en dos celdas de la hoja Población. Si falta el número, no se escribe nada. */
function cifraConFuente(d: Dato<number>, celdaNumero: string, celdaFuente: string): CeldaModelo[] {
  if (d.valor === null) return [];
  return [
    { hoja: "Población", celda: celdaNumero, valor: numero(d.valor) },
    { hoja: "Población", celda: celdaFuente, valor: fuenteEnTexto(d) ?? "" },
  ];
}

/** Las actividades de un producto y, si es el principal, los costos transversales después. */
const nombresActividades = (producto: ProductoMga, costos: CostosCadena | null) => [
  ...producto.actividades.map((a) => a.nombre),
  ...(costos?.productos[producto.id]?.transversales ?? []).map((t) => t.nombre),
];

/** Los productos en el orden de la hoja Cadena de valor: por objetivo, en el orden de los objetivos. */
function productosEnOrden(modelo: ModeloMga) {
  const objetivos = modelo.identificacion.objetivosEspecificos.map((o) => o.id);
  const orden = (id: string | null) => (id === null || !objetivos.includes(id) ? Number.MAX_SAFE_INTEGER : objetivos.indexOf(id));
  return modelo.preparacion.productos.toSorted((a, b) => orden(a.objetivoId) - orden(b.objetivoId));
}

/** Los riesgos de cada sección de la hoja Riesgos: el objetivo general, tres productos y dos actividades. */
function riesgosPorSeccion(modelo: ModeloMga) {
  const riesgos = modelo.preparacion.riesgos;
  const de = (refId: string) => riesgos.filter((r) => r.refId === refId);
  const productos = productosEnOrden(modelo);
  const actividades = productos.flatMap((p) => p.actividades).filter((a) => de(a.id).length > 0);
  return {
    proposito: riesgos.filter((r) => r.nivel === "proposito"),
    productos: productos.map((p) => de(p.id)),
    actividades: actividades.map((a) => de(a.id)),
  };
}

/** Las filas de una sección de la hoja Riesgos, con las que sobran en blanco. */
function filasRiesgo({ primera, filas }: { primera: number; filas: number }, riesgos: RiesgoMga[]): CeldaModelo[] {
  return Array.from({ length: filas }, (_, i) => {
    const r = riesgos[i];
    const fila = primera + i;
    const celda = (columna: string, valor: string | undefined) => ({ hoja: "Riesgos", celda: `${columna}${fila}`, valor: valor ?? "" });
    return [
      celda("A", r && NOMBRE_TIPO_RIESGO[r.tipo]),
      celda("B", r?.descripcion),
      celda("C", r && PROBABILIDAD[r.probabilidad - 1]),
      celda("D", r && IMPACTO[r.impacto - 1]),
      celda("E", r?.efectos),
      celda("F", r?.mitigacion),
    ];
  }).flat();
}

/**
 * Las celdas de la plantilla de requerimientos MGA que salen del modelo:
 * problemática, participantes, población, objetivos con el indicador del
 * general, cadena de valor, alternativa con su análisis técnico, localización
 * y riesgos
 * (Fase 4 de `docs/planes/2026-12-modelo-central-mga.md`). Se escriben después
 * de las del llenador y pisan lo que él haya puesto en esas celdas, porque
 * el modelo manda. Una sección del modelo vacía no se escribe: queda lo del
 * llenador. Lo que el modelo no tiene (los planes de desarrollo, la región)
 * lo sigue llenando Hugo con la idea.
 *
 * La disposición es la de la plantilla de la ART (ver la guía en
 * `server/guias.ts`): la columna B de Objetivos y la A de Cadena de valor
 * traen por fórmula las causas directas y los objetivos, en el mismo orden.
 */
export function celdasDelModelo(modelo: ModeloMga, costos: CostosCadena | null = null): CeldaModelo[] {
  const { identificacion, preparacion } = modelo;
  const celdas: CeldaModelo[] = [];

  // Problemática.
  if (identificacion.problema.enunciado.trim()) celdas.push({ hoja: "Problemática", celda: "B3", valor: identificacion.problema.enunciado.trim() });
  if (identificacion.causas.length > 0) celdas.push(...ramas(identificacion.causas, 3));
  if (identificacion.efectos.length > 0) celdas.push(...ramas(identificacion.efectos, 14));
  const magnitud = identificacion.problema.magnitud;
  if (magnitud.valor) {
    const fuente = fuenteEnTexto(magnitud);
    celdas.push({
      hoja: "Problemática",
      celda: "B37",
      valor: `${magnitud.valor.cantidad.toLocaleString("es-CO")} ${magnitud.valor.unidad} en ${magnitud.valor.anio}.${fuente ? ` Fuente: ${fuente}.` : ""}`,
    });
  }

  // Participantes.
  if (identificacion.participantes.length > 0) {
    for (let i = 0; i < PARTICIPANTES; i++) {
      const p = identificacion.participantes[i];
      const fila = 3 + i;
      celdas.push(
        { hoja: "Participantes", celda: `B${fila}`, valor: p?.actor ?? "" },
        { hoja: "Participantes", celda: `C${fila}`, valor: p?.entidad ?? "" },
        { hoja: "Participantes", celda: `D${fila}`, valor: p ? POSICIONES[p.posicion] : "" },
        { hoja: "Participantes", celda: `E${fila}`, valor: p?.interes ?? "" },
        { hoja: "Participantes", celda: `F${fila}`, valor: p?.contribucion ?? "" },
      );
    }
  }

  // Población: la afectada, la objetivo y sus características con fuente.
  celdas.push(...cifraConFuente(identificacion.poblacion.afectada, "C4", "C5"), ...cifraConFuente(identificacion.poblacion.objetivo, "C15", "C16"));
  for (const c of identificacion.poblacion.caracteristicas) {
    const fila = filaCaracteristica(c.categoria);
    if (fila !== null) celdas.push(...cifraConFuente(c.valor, `D${fila}`, `E${fila}`));
  }

  // Objetivos: el general, y el específico de cada causa directa en el orden de las causas.
  if (identificacion.objetivoGeneral.trim()) celdas.push({ hoja: "Objetivos", celda: "C5", valor: identificacion.objetivoGeneral.trim() });
  const mide = identificacion.indicadoresObjetivo?.[0];
  if (mide) {
    celdas.push(
      { hoja: "Objetivos", celda: "B8", valor: mide.nombre },
      { hoja: "Objetivos", celda: "C8", valor: mide.unidad ?? "" },
      { hoja: "Objetivos", celda: "D8", valor: mide.meta.valor === null ? "" : numero(mide.meta.valor) },
      { hoja: "Objetivos", celda: "F8", valor: mide.verificacion },
    );
  }
  const directas = identificacion.causas.filter((c) => c.padreId === null).slice(0, DIRECTOS);
  // El objetivo de cada casilla: el que atiende esa causa. Los que no atienden ninguna van en las casillas libres.
  const porCasilla = directas.map((causa) => identificacion.objetivosEspecificos.find((o) => o.causaIds.includes(causa.id)) ?? null);
  const sueltos = identificacion.objetivosEspecificos.filter((o) => !porCasilla.includes(o));
  const casillas = Array.from({ length: DIRECTOS }, (_, i) => porCasilla[i] ?? (i < directas.length ? null : (sueltos.shift() ?? null)));
  if (identificacion.objetivosEspecificos.length > 0) {
    casillas.forEach((o, i) => celdas.push({ hoja: "Objetivos", celda: `C${16 + i}`, valor: o?.texto ?? "" }));
  }

  // Cadena de valor: en las filas de cada objetivo, sus productos (de cuatro filas) con sus actividades.
  if (preparacion.productos.length > 0) {
    casillas.forEach((objetivo, i) => {
      const base = 3 + 12 * i;
      const productos = objetivo ? preparacion.productos.filter((p) => p.objetivoId === objetivo.id) : [];
      for (let j = 0; j < PRODUCTOS_POR_OBJETIVO; j++) {
        const producto = productos[j];
        const actividades = producto ? nombresActividades(producto, costos) : [];
        const fila = base + ACTIVIDADES_POR_PRODUCTO * j;
        celdas.push({ hoja: "Cadena de valor", celda: `B${fila}`, valor: producto ? [producto.codigoDnp, producto.nombre].filter(Boolean).join(" ") : "" });
        for (let k = 0; k < ACTIVIDADES_POR_PRODUCTO; k++) {
          celdas.push({ hoja: "Cadena de valor", celda: `C${fila + k}`, valor: actividades[k] ?? "" });
        }
      }
    });
  }

  // Alternativa: la del proyecto con su X y la primera descartada.
  const alternativas = preparacion.alternativas;
  if (alternativas.length > 0) {
    const elegida = alternativas.find((a) => a.seleccionada);
    const otra = alternativas.find((a) => !a.seleccionada);
    celdas.push(
      { hoja: "Alternativa", celda: "C3", valor: (elegida ?? alternativas[0]).nombre },
      { hoja: "Alternativa", celda: "D3", valor: elegida ? "X" : "" },
      { hoja: "Alternativa", celda: "C4", valor: elegida ? (otra?.nombre ?? "") : (alternativas[1]?.nombre ?? "") },
      { hoja: "Alternativa", celda: "D4", valor: "" },
    );
  }

  if (preparacion.analisisTecnico) celdas.push({ hoja: "Análisis técnico alternativa", celda: "B3", valor: preparacion.analisisTecnico });

  // Localización: la X de cada factor y, si algún sitio tiene coordenadas, un renglón por sitio.
  const factores = preparacion.factoresLocalizacion ?? [];
  if (factores.length > 0) {
    FACTORES_LOCALIZACION.forEach((f, i) => celdas.push({ hoja: "Localización", celda: `D${PRIMER_FACTOR + i}`, valor: factores.includes(f) ? "X" : "" }));
  }
  if (modelo.sitios.some((s) => s.coordenadas)) {
    for (let i = 0; i < Math.max(modelo.sitios.length, SITIOS_DE_EJEMPLO); i++) {
      const s = modelo.sitios[i];
      const fila = PRIMER_SITIO + i;
      // La región y el departamento (B y C) los pone el llenador. En un renglón que sobra se borran.
      if (!s) celdas.push({ hoja: "Localización", celda: `B${fila}`, valor: "" }, { hoja: "Localización", celda: `C${fila}`, valor: "" });
      celdas.push(
        { hoja: "Localización", celda: `D${fila}`, valor: s?.municipio ?? "" },
        { hoja: "Localización", celda: `G${fila}`, valor: s?.nombre ?? "" },
        { hoja: "Localización", celda: `H${fila}`, valor: s?.coordenadas ? numero(s.coordenadas[0]) : "" },
        { hoja: "Localización", celda: `I${fila}`, valor: s?.coordenadas ? numero(s.coordenadas[1]) : "" },
      );
    }
  }

  // Riesgos: los del objetivo general, de los tres primeros productos y de dos actividades.
  if (preparacion.riesgos.length > 0) {
    const secciones = riesgosPorSeccion(modelo);
    celdas.push(
      ...filasRiesgo(SECCION_PROPOSITO, secciones.proposito),
      ...SECCIONES_PRODUCTO.flatMap((s, i) => filasRiesgo(s, secciones.productos[i] ?? [])),
      ...SECCIONES_ACTIVIDAD.flatMap((s, i) => filasRiesgo(s, secciones.actividades[i] ?? [])),
    );
  }

  return celdas;
}

/**
 * Lo que del modelo no cabe en la plantilla, para los pendientes del formato:
 * más ramas, participantes, productos o actividades que casillas.
 */
export function sobrantesDelModelo(modelo: ModeloMga, costos: CostosCadena | null = null): string[] {
  const { identificacion, preparacion } = modelo;
  const avisos: string[] = [];
  const causas = directosConIndirectos(identificacion.causas);
  const efectos = directosConIndirectos(identificacion.efectos);
  if (causas.length > DIRECTOS || causas.some((r) => r.indirectos.length > INDIRECTOS)) {
    avisos.push(`El árbol de problemas tiene más causas de las que caben en la hoja Problemática (${DIRECTOS} directas con ${INDIRECTOS} indirectas cada una). Pásalas completas en la MGA Web.`);
  }
  if (efectos.length > DIRECTOS || efectos.some((r) => r.indirectos.length > INDIRECTOS)) {
    avisos.push(`El árbol de problemas tiene más efectos de los que caben en la hoja Problemática. Pásalos completos en la MGA Web.`);
  }
  if (identificacion.participantes.length > PARTICIPANTES) {
    avisos.push(`Hay ${identificacion.participantes.length} participantes y la hoja trae ${PARTICIPANTES} filas. Los demás van directo en la MGA Web.`);
  }
  const sinCasilla = preparacion.productos.filter((p) => !p.objetivoId || !identificacion.objetivosEspecificos.some((o) => o.id === p.objetivoId));
  if (sinCasilla.length > 0) {
    avisos.push(`${sinCasilla.length === 1 ? "Un producto no tiene" : `${sinCasilla.length} productos no tienen`} objetivo específico y no está en la hoja Cadena de valor: ${sinCasilla.map((p) => p.nombre).join(", ")}.`);
  }
  const porObjetivo = identificacion.objetivosEspecificos.some((o) => preparacion.productos.filter((p) => p.objetivoId === o.id).length > PRODUCTOS_POR_OBJETIVO);
  const actividades = preparacion.productos.some((p) => p.actividades.length > ACTIVIDADES_POR_PRODUCTO);
  if (porObjetivo || actividades) {
    avisos.push(`La cadena de valor tiene más productos o actividades de los que caben en la hoja (${PRODUCTOS_POR_OBJETIVO} productos por objetivo, ${ACTIVIDADES_POR_PRODUCTO} actividades por producto). Pásala completa en la MGA Web.`);
  }
  for (const p of preparacion.productos) {
    const fuera = (costos?.productos[p.id]?.transversales ?? []).slice(Math.max(0, ACTIVIDADES_POR_PRODUCTO - p.actividades.length));
    if (fuera.length > 0) avisos.push(`Agrega en la MGA Web estas actividades del producto ${p.nombre}, que no caben en la hoja: ${fuera.map((t) => t.nombre.toLowerCase()).join(", ")}.`);
  }
  const caracteristicas = identificacion.poblacion.caracteristicas.filter((c) => c.valor.valor !== null && filaCaracteristica(c.categoria) === null);
  if (caracteristicas.length > 0) {
    avisos.push(`Estas características de la población no tienen renglón en la hoja Población: ${caracteristicas.map((c) => c.categoria).join(", ")}.`);
  }
  const delObjetivo = identificacion.indicadoresObjetivo ?? [];
  if (delObjetivo.length > 1) {
    avisos.push(`El objetivo general tiene ${delObjetivo.length} indicadores y la hoja Objetivos trae uno. Agrega en la MGA Web: ${delObjetivo.slice(1).map((i) => i.nombre).join(", ")}.`);
  }
  const gestion = modelo.programacion.indicadoresGestion ?? [];
  if (gestion.length > 0) {
    avisos.push(`Agrega en la MGA Web los indicadores de gestión: ${gestion.map((i) => (i.codigoDnp ? `${i.nombre} (${i.codigoDnp})` : i.nombre)).join(", ")}.`);
  }
  if (preparacion.riesgos.some((r) => r.supuesto)) {
    avisos.push("La plantilla no trae los supuestos. Pasa el de cada riesgo al resumen del proyecto en la MGA Web.");
  }
  if (modelo.sitios.length > 1 && modelo.sitios.some((s) => s.coordenadas)) {
    avisos.push("Revisa en la hoja Localización la región y el departamento de cada sitio.");
  }
  if (preparacion.alternativas.length > 2) {
    avisos.push(`Hay ${preparacion.alternativas.length} alternativas y la hoja Alternativa trae dos. Las demás van directo en la MGA Web.`);
  }
  if (preparacion.riesgos.length > 0) {
    const secciones = riesgosPorSeccion(modelo);
    const fuera =
      Math.max(0, secciones.proposito.length - SECCION_PROPOSITO.filas) +
      secciones.productos.reduce((n, rs, i) => n + Math.max(0, rs.length - (SECCIONES_PRODUCTO[i]?.filas ?? 0)), 0) +
      secciones.actividades.reduce((n, rs, i) => n + Math.max(0, rs.length - (SECCIONES_ACTIVIDAD[i]?.filas ?? 0)), 0);
    if (fuera > 0) {
      avisos.push(
        `${fuera === 1 ? "Un riesgo no cabe" : `${fuera} riesgos no caben`} en la hoja Riesgos (objetivo general, tres productos y dos actividades). Pásalos en la MGA Web.`,
      );
    }
  }
  return avisos;
}
