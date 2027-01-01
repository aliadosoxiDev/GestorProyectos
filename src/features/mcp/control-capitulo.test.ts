import { describe, expect, it } from "vitest";
import type { DatosDocumento } from "@/db/schema";
import { cronogramaCompleto } from "@test/fixtures/presupuesto";
import { marcadoresRotos, revisarCifrasNuevas } from "./control-capitulo";

const SIN_DATOS: DatosDocumento = { modelo: null, presupuesto: null, cronograma: null, parametros: null };
/** Un párrafo nuevo con una cita de un documento. */
const avisos = (despues: string, fragmento: string, { antes = null, texto = fragmento }: { antes?: string | null; texto?: string } = {}) =>
  revisarCifrasNuevas([{ antes, despues }], [{ documento: "Soporte.pdf", fragmento }], [{ documento: "Soporte.pdf", texto, paginas: null }], SIN_DATOS).avisos;

describe("marcadoresRotos", () => {
  const antes = "La población es de {{poblacion_objetivo}} personas. Cuesta {{valor_total}}.";
  it("rechaza perder un marcador, uno que no existe y uno mal escrito", () => {
    expect(marcadoresRotos(antes, "La población es de 1.200 personas. Cuesta {{valor_total}}.")).toContain("{{poblacion_objetivo}}");
    expect(marcadoresRotos(antes, `${antes} Son {{numero_sedes}} sedes.`)).toContain("{{numero_sedes}}");
    expect(marcadoresRotos(antes, `${antes} Son {{Valor Total}}.`)).toContain("mal escrito");
  });
  it("deja mover uno, repetirlo y cambiar lo demás", () => {
    expect(marcadoresRotos(antes, "Con {{ valor_total }} se atiende a {{poblacion_objetivo}} personas. En total, {{valor_total}}.")).toBeNull();
  });
});

describe("revisarCifrasNuevas", () => {
  it.each([
    ["otra cifra", "Se atienden 1.480 estudiantes.", "Matrícula total: 1.408 estudiantes."],
    ["otra unidad", "El costo es de 820 millones.", "Costo de la obra: 802 millones de pesos."],
    ["un porcentaje corrido", "La cobertura es del 61 %.", "Cobertura neta: 6,1 %"],
    ["otra fecha", "La visita fue el 14 de marzo de 2026.", "Acta de visita del 14 de marzo de 2025"],
  ])("avisa con %s", (_, despues, fragmento) => expect(avisos(despues, fragmento).length).toBeGreaterThan(0));

  it("avisa si la cifra cambió de sentido dentro de la misma frase", () => {
    expect(avisos("Son 18 sedes en 12 meses.", "Acta del comité técnico de obra", { antes: "Son 12 sedes en 18 meses." })).toHaveLength(2);
  });

  it("dice dónde está el número si no está en lo citado", () => {
    const [aviso] = avisos("La vereda tiene 245 hogares.", "Censo de la vereda El Roble", { texto: "Censo de la vereda El Roble. Hay 245 hogares." });
    expect(aviso).toContain("sí sale en");
  });

  it("no se queja de lo que ya decía la frase ni de un número de ley, y dice qué no cotejó", () => {
    const r = revisarCifrasNuevas(
      [{ antes: "Hay 45 aulas.", despues: "Hay 45 aulas, según el artículo 238 de la Ley 1819 de 2016, en 3 sedes." }], [], [], SIN_DATOS,
    );
    expect(r.avisos).toEqual([]);
    expect(r.sinCotejar.join(" ")).toMatch(/Ley 1819 de 2016.*3 sedes/);
  });
});

/**
 * Textos de sectores y formas distintas, para medir el cotejo. En los primeros
 * la prosa dice lo mismo que su soporte con otro formato. En los segundos la
 * cifra está cambiada.
 */
const BIEN: [prosa: string, soporte: string][] = [
  ["El acueducto de la vereda La Cristalina abastece a 1.284 habitantes con un caudal de 4,5 litros por segundo.", "Población servida: 1284 hab. Caudal medio diario 4.5 L/s"],
  ["La vía Mocoa a Villagarzón tiene 17,3 kilómetros y un tránsito promedio de 2.150 vehículos al día.", "Longitud del tramo 17.3 km. TPD = 2,150 vehículos"],
  ["El hospital cuenta con 64 camas, de las cuales 18 son de urgencias.", "CAPACIDAD INSTALADA | Camas totales | 64 | Urgencias | 18"],
  ["La inversión asciende a $ 3.450 millones.", "Valor estimado de la intervención: 3.450 millones de pesos"],
  ["El contrato se firmó el 23 de mayo de 2024 por $ 812.450.000.", "Fecha de suscripción: 23 de mayo de 2024. Valor: $812.450.000,00"],
  ["La tasa de deserción pasó del 3,8 % en 2022 al 5,2 % en 2024.", "Tasa de deserción intraanual. 2022: 3,8% 2023: 4,4% 2024: 5,2%"],
  ["Se reemplazarán 36 luminarias de 150 vatios.", "Suministro e instalación luminaria LED 150W, cantidad 36"],
  ["El predio tiene un área de 2.340 m2 y matrícula inmobiliaria 290-45871.", "Matrícula inmobiliaria No. 290-45871. Área: 2.340 m2"],
  ["Los 1.120 pupitres se entregan en 14 instituciones educativas.", "Pupitre unipersonal 1120 und. Instituciones: 14"],
  ["La Ley 2294 de 2023 adoptó el plan, y el municipio tiene 48.310 habitantes.", "Proyección DANE de población total: 48.310"],
  ["Según la Resolución 0448 de 2025, la temporada seca afecta a 27 veredas.", "Veredas con desabastecimiento: 27"],
  ["El tanque almacena 120 metros cúbicos y se construyó en 1998.", "Tanque semienterrado de 120 m3, año de construcción 1998"],
  ["En la Tabla 14 se listan los 52 puntos de captación.", "Total de puntos de captación georreferenciados: 52"],
  ["El índice de pobreza multidimensional rural es de 41,7 %, frente al 19,6 % nacional.", "IPM 2018. Centros poblados y rural disperso 41,7. Nacional 19,6"],
  ["Cada aula mide 7,20 por 8,10 metros.", "Aula tipo: 7.20 m x 8.10 m"],
  ["La interventoría dura 11 meses, hasta noviembre de 2027.", "Plazo de la interventoría: 11 meses. Terminación prevista: noviembre de 2027"],
  ["El 72 % de los hogares cocina con leña, es decir 389 familias.", "Uso de leña: 389 hogares (72%)"],
  ["La dotación incluye 250 tabletas con 64 GB de almacenamiento.", "Tableta 10 pulgadas, 64 GB, cantidad: 250"],
  ["Se sembrarán 12.500 árboles nativos en 25 hectáreas.", "Meta de siembra 12.500 individuos en un área de 25 ha"],
  ["El puente peatonal tiene 38 metros de luz y soporta 400 kilogramos por metro cuadrado.", "Luz libre: 38,00 m. Carga viva: 400 kg/m2"],
];
const MAL: [prosa: string, soporte: string][] = [
  ["El acueducto abastece a 1.824 habitantes.", "Población servida: 1284 hab."],
  ["La vía tiene 173 kilómetros.", "Longitud del tramo 17.3 km"],
  ["El hospital cuenta con 46 camas.", "Camas totales | 64"],
  ["La inversión asciende a $ 3.540 millones.", "Valor estimado: 3.450 millones de pesos"],
  ["El contrato se firmó el 25 de mayo de 2024.", "Fecha de suscripción: 23 de mayo de 2024"],
  ["La deserción llegó al 52 % en 2024.", "2024: 5,2%"],
  ["Se reemplazarán 63 luminarias.", "Luminaria LED, cantidad 36"],
  ["El predio tiene 2.430 m2.", "Área: 2.340 m2"],
  ["Los pupitres se entregan en 41 instituciones.", "Instituciones: 14"],
  ["El municipio tiene 48.130 habitantes.", "Proyección DANE: 48.310"],
  ["La obra termina en noviembre de 2026.", "Terminación prevista: noviembre de 2027"],
  ["El 27 % de los hogares cocina con leña.", "Uso de leña: 389 hogares (72%)"],
];

it("medido con textos de otros sectores: una falsa alarma en 20 y ninguna cifra cambiada que pase", () => {
  // «38,00» en el soporte se lee como una medida exacta y no como el 38 de la prosa (ver `lectura-numeros.ts`).
  expect(BIEN.flatMap(([p, s]) => avisos(p, s))).toEqual(["«38 metros» no aparece en los documentos citados."]);
  expect(MAL.filter(([p, s]) => avisos(p, s).length === 0)).toEqual([]);
});

describe("cambios sobre una cifra que ya estaba", () => {
  const sinCita = (antes: string, despues: string) => revisarCifrasNuevas([{ antes, despues }], [], [], SIN_DATOS).avisos;

  it.each([
    ["El muro mide 2,5 metros.", "El muro mide 25 metros."],
    ["La cobertura es del 7,5 %.", "La cobertura es del 75 %."],
    ["Hay 15 sedes en el municipio.", "Hay 5 sedes en el municipio."],
    ["Hay 5 sedes en el municipio.", "Hay 15 sedes en el municipio."],
    ["Consumen 1.250 litros.", "Consumen 12,50 litros."],
    ["Vale $ 3,4 millones.", "Vale $ 34 millones."],
    ["El lote tiene 0,75 hectáreas.", "El lote tiene 75 hectáreas."],
    ["Son 120.000 pesos por hora.", "Son 12.000 pesos por hora."],
    ["La pendiente es de 8,0 grados.", "La pendiente es de 80 grados."],
    ["Cubre el 7,5 % de la meta.", "Cubre el 7 % de la meta."],
    ["Se pagan 4 cuotas.", "Se pagan 9 cuotas."],
    ["Cuesta 620 millones.", "Cuesta 620 mil millones."],
    ["La presión es de 30 psi.", "La presión es de 3 psi."],
  ])("avisa si «%s» pasa a «%s»", (antes, despues) => expect(sinCita(antes, despues)).not.toEqual([]));

  it.each([
    ["El muro mide 2,5 metros.", "El muro perimetral mide 2.5 metros."],
    ["Consumen 1250 litros al día.", "Al día, las familias consumen 1.250 litros."],
    ["La cobertura es del 7,50 %.", "La cobertura es del 7,5 %, la más baja del departamento."],
    ["Vale $ 3.400.000.", "El equipo vale $3.400.000, puesto en la sede."],
    ["Hay 5 sedes y 15 docentes.", "Hay 15 docentes en 5 sedes."],
    ["Cuesta 620 millones.", "La obra cuesta 620 millones de pesos."],
    ["Inició el 3 de junio de 2025.", "La obra inició el 3 de junio de 2025."],
    ["El tubo es de 110 mm y el tramo de 85 m.", "El tramo de 85 m usa tubo de 110 mm."],
    ["Atiende a 2 350 personas.", "Atiende a 2.350 personas."],
    ["Son 48 cupos, 24 por jornada.", "Son 48 cupos: 24 por jornada."],
    ["La tasa fue de 12,8 por cada 1.000 nacidos.", "En el municipio, la tasa fue de 12,8 por cada 1.000 nacidos vivos."],
    ["Trabajan 9 enfermeras.", "En el turno trabajan 9 enfermeras."],
  ])("no avisa si «%s» se reescribe como «%s»", (antes, despues) => expect(sinCita(antes, despues)).toEqual([]));

  it("avisa si se escribe a mano la duración que tiene su marcador", () => {
    const datos = { ...SIN_DATOS, cronograma: { actividades: [{ ...cronogramaCompleto.actividades[0], inicio: 0, semanas: 32 }] } };
    expect(revisarCifrasNuevas([{ antes: null, despues: "Dura 8 meses." }], [], [], datos).avisos.join()).toContain("{{duracion_meses}}");
  });
});

/** Segunda medición, con textos que no se usaron al programar ni en la primera. */
const BIEN_2: [prosa: string, soporte: string][] = [
  ["El relleno sanitario recibe 86,4 toneladas diarias.", "Disposición promedio: 86.4 ton/día"],
  ["La casa de la cultura tiene 1.065 metros cuadrados construidos.", "Área construida 1065 m²"],
  ["El 31,25 % del censo electoral es rural.", "Rural: 31,25%. Urbano: 68,75%"],
  ["Se capacitará a 140 madres comunitarias en 6 talleres.", "Participantes 140, talleres 6"],
  ["El distrito de riego cubre 2.780 hectáreas y beneficia a 412 usuarios.", "Usuarios: 412. Área neta: 2.780 ha"],
  ["La tarifa media es de $ 1.870,50 por metro cúbico.", "Tarifa media: $1.870,50/m3"],
  ["La última creciente fue el 19 de noviembre de 2023.", "Evento registrado el 19 de noviembre de 2023, a las 4:20 a. m."],
  ["El proyecto compra 3 ambulancias por $ 1.140 millones.", "3 ambulancias TAB. Total 1.140 millones"],
  ["La biblioteca presta servicio a 5.600 lectores al año.", "Lectores registrados en el año: 5,600"],
  ["El mercado campesino reúne a 95 productores cada 15 días.", "Frecuencia: cada 15 días. Productores inscritos: 95"],
  ["La red de alcantarillado suma 23,75 kilómetros.", "Longitud total de la red: 23.75 km"],
  ["La concentración de arsénico es de 0,012 miligramos por litro.", "Arsénico 0,012 mg/L"],
  ["Por el Decreto 1077 de 2015, el municipio revisó 18 concesiones.", "Concesiones revisadas: 18"],
  ["El albergue recibió a 77 personas durante 45 noches.", "Ocupación: 77 personas, 45 noches"],
  ["El tramo crítico va del kilómetro 12 al 19.", "Tramo crítico PR 12+000 a PR 19+000"],
  ["La planta opera al 62 % de su capacidad, que es de 340 litros por segundo.", "Capacidad instalada 340 l/s, uso 62%"],
];
const MAL_2: [prosa: string, soporte: string][] = [
  ["El relleno recibe 864 toneladas diarias.", "Disposición promedio: 86.4 ton/día"],
  ["La casa tiene 10.650 metros cuadrados.", "Área construida 1065 m²"],
  ["El 3,125 % del censo es rural.", "Rural: 31,25%"],
  ["El distrito cubre 278 hectáreas.", "Área neta: 2.780 ha"],
  ["La última creciente fue el 19 de noviembre de 2022.", "Evento registrado el 19 de noviembre de 2023"],
  ["Las ambulancias cuestan $ 11.400 millones.", "3 ambulancias TAB. Total 1.140 millones"],
  ["La red suma 2.375 kilómetros.", "Longitud total de la red: 23.75 km"],
  ["La concentración es de 0,12 miligramos por litro.", "Arsénico 0,012 mg/L"],
  ["El albergue recibió a 77 personas durante 54 noches.", "Ocupación: 77 personas, 45 noches"],
  ["La planta opera al 6,2 % de su capacidad.", "Capacidad instalada 340 l/s, uso 62%"],
];
it("segunda medición, con citas", () => {
  expect(BIEN_2.flatMap(([p, s]) => avisos(p, s))).toEqual([]);
  expect(MAL_2.filter(([p, s]) => avisos(p, s).length === 0)).toEqual([]);
});
