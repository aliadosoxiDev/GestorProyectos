import divipola from "../../contenido/divipola.json";

/**
 * Nombres de territorio para consultar fuentes públicas que no usan la
 * DIVIPOLA al pie de la letra. Cada fuente escribe distinto: SECOP I pone
 * "San Miguel de Mocoa", SECOP II "Leguízamo" y "Cali", el DNP "Quindio".
 * Se reconoce cualquiera de esas formas y se consultan todas.
 */

/**
 * Otras formas de escribir un municipio, por departamento. Salen de comparar
 * los valores de SECOP I (f789-7hwg), SECOP II (p6dx-8zbt, jbjy-vk9h) y la
 * localización del DNP (xikz-44ja) con la DIVIPOLA el 2026-12-13. Las que
 * solo difieren en tildes o mayúsculas no hacen falta.
 */
export const ALIAS_MUNICIPIOS: Record<string, Record<string, readonly string[]>> = {
  "Amazonas": { "Mirití - Paraná": ["Miriti-Paraná"] },
  "Antioquia": {
    "Carolina": ["Carolina del Príncipe"], "Donmatías": ["Don Matías"], "Peñol": ["El Peñol"], "Retiro": ["El Retiro"],
    "San Andrés de Cuerquía": ["San Andrés"], "San Pedro de los Milagros": ["San Pedro"],
    "San Vicente Ferrer": ["San Vicente"], "Santa Fé de Antioquia": ["Santafé de Antioquia"],
  },
  "Bogotá, D.C.": { "Bogotá, D.C.": ["Bogotá D.C.", "Bogotá", "Distrito Capital"] },
  "Bolívar": {
    "Cartagena de Indias": ["Cartagena"], "San Estanislao": ["San Estanislao de Kostka"],
    "Santa Cruz de Mompox": ["Mompós", "Mompox"], "Santa Rosa": ["Santa Rosa de Lima"],
  },
  "Boyacá": { "Chíquiza": ["Chíquiza (San Pedro de Iguaque)"], "Güicán de la Sierra": ["Güicán"] },
  "Cauca": {
    "López de Micay": ["López"], "Páez": ["Paez/Belalcazar"], "Piendamó - Tunía": ["Piendamó"],
    "Sotará - Paispamba": ["Sotará", "Sotará Paispamba"],
  },
  "Cesar": { "Manaure Balcón del Cesar": ["Manaure"] },
  "Chocó": { "Bajo Baudó": ["Bajo Baudó/Pizarro"], "Medio San Juan": ["Medio San Juan/Andagoya"], "Nuevo Belén de Bajirá": ["Belén de Bajirá"] },
  "Córdoba": { "Purísima de la Concepción": ["Purísima"], "San Andrés de Sotavento": ["San Andrés Sotavento"] },
  "Cundinamarca": { "San Juan de Rioseco": ["San Juan de Río Seco"] },
  "Guainía": { "Barrancominas": ["Barranco Minas"] },
  "Huila": { "Pital": ["El Pital"] },
  "Magdalena": { "Ariguaní": ["Ariguaní/El Dificil"], "Cerro de San Antonio": ["Cerro San Antonio"], "Chivolo": ["Chibolo"] },
  "Nariño": { "Cuaspud Carlosama": ["Cuaspud/Carlosama", "Cuaspud"], "Roberto Payán": ["Roberto Payán/San José"], "San Andrés de Tumaco": ["Tumaco"] },
  "Norte de Santander": {
    "La Playa": ["La Playa de Belen"], "Salazar": ["Salazar de las Palmas"],
    "San José de Cúcuta": ["Cúcuta"], "Silos": ["Santodomigo de Silos", "Santo Domingo de Silos"],
  },
  "Putumayo": {
    "Mocoa": ["San Miguel de Mocoa", "San Miguel Agreda de Mocoa"], "Puerto Leguízamo": ["Leguízamo"],
    "San Miguel": ["San Miguel (La Dorada)"], "Valle del Guamuez": ["Valle del Guamuez/La Hormiga"],
    "Villagarzón": ["Villa Garzón/Villa Amazonica", "Villa Garzón"],
  },
  "Sucre": { "San José de Toluviejo": ["Toluviejo", "Tolú Viejo"], "San Luis de Sincé": ["Sincé"] },
  "Tolima": {
    "Armero": ["Guayabal"], "Espinal": ["El Espinal"], "Guamo": ["El Guamo"], "Líbano": ["El Líbano"],
    "San Sebastián de Mariquita": ["Mariquita"],
  },
  "Valle del Cauca": { "Santiago de Cali": ["Cali"] },
  "Vaupés": { "Papunahua": ["Papunaua"] },
};

export const ALIAS_DEPARTAMENTOS: Record<string, readonly string[]> = {
  "Bogotá, D.C.": ["Bogotá D.C.", "Distrito Capital de Bogotá", "Bogotá"],
  "Archipiélago de San Andrés, Providencia y Santa Catalina": ["San Andrés, Providencia y Santa Catalina", "Archipiélago de San Andrés", "San Andrés"],
};

/** Para comparar: sin tildes, mayúsculas ni espacios de más. */
const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Lo que se compara con `upper(columna)` en Socrata: cada forma en mayúsculas,
 * con y sin tildes, porque las fuentes mezclan las dos.
 */
function variantes(nombres: readonly string[]) {
  return [...new Set(nombres.flatMap((n) => [n.trim().replace(/\s+/g, " ").toUpperCase(), plano(n)]))];
}

const nombresDepartamento = (nombre: string) => [nombre, ...(ALIAS_DEPARTAMENTOS[nombre] ?? [])];

/** El departamento de la DIVIPOLA y todas sus formas, o solo la escrita si no se reconoce. */
export function departamentoConsultable(escrito: string) {
  const buscado = plano(escrito);
  const encontrado = divipola.find((d) => nombresDepartamento(d.nombre).some((n) => plano(n) === buscado));
  return {
    nombre: encontrado?.nombre ?? null,
    variantes: variantes(encontrado ? nombresDepartamento(encontrado.nombre) : [escrito]),
  };
}

/**
 * El municipio de la DIVIPOLA y todas sus formas. Si el nombre existe en
 * varios departamentos y no se indicó cuál, falla con la lista para que se
 * elija: mezclar municipios homónimos daría antecedentes de otro lugar. Un
 * nombre que no está en la DIVIPOLA se consulta tal cual.
 */
export function municipioConsultable(escrito: string, departamento?: string) {
  const buscado = plano(escrito);
  const dep = departamento ? departamentoConsultable(departamento).nombre : null;
  const coincidencias = divipola.flatMap((d) => {
    if (dep && d.nombre !== dep) return [];
    const alias = ALIAS_MUNICIPIOS[d.nombre] ?? {};
    return d.municipios
      .map((m) => ({ departamento: d.nombre, nombre: m, nombres: [m, ...(alias[m] ?? [])] }))
      .filter((m) => m.nombres.some((n) => plano(n) === buscado));
  });
  if (coincidencias.length > 1) {
    const lista = coincidencias.map((m) => `${m.nombre} (${m.departamento})`).join(", ");
    throw new Error(`Hay varios municipios con ese nombre: ${lista}. Indica el departamento`);
  }
  const [m] = coincidencias;
  return { nombre: m?.nombre ?? null, departamento: m?.departamento ?? null, variantes: variantes(m ? m.nombres : [escrito]) };
}
