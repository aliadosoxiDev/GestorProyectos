import "server-only";
import type { EquipoCosteado, Presupuesto } from "@/db/schema";
import { calcularPresupuesto, TARIFA_GMF, TARIFA_IVA, type EquipoCalculado } from "../domain/calculo";
import { abrirLibro, altoPara, cerrarLibro, rehacerHoja, type Celda, type FilaNueva } from "./hoja-xlsx";

/**
 * El presupuesto en la plantilla de Aliados Oxi (`15. Plantilla
 * Presupuesto.xlsx`): hoja Presupuesto final con un bloque por componente y
 * el AIU si hay obra, los costos transversales, y las hojas Gerencia e Interventoría con su
 * equipo. Lleva las fórmulas de la plantilla, así quien corrija una cifra en
 * Excel ve los totales al día, y cada fórmula guarda el valor que calcula
 * `calculo.ts` para quien abra el archivo sin recalcular.
 */

const HOJA_PRESUPUESTO = "Presupuesto final";
const HOJA_GERENCIA = "Gerencia";
const HOJA_INTERVENTORIA = "Interventoría";

const texto = (t: string): Celda => ({ texto: t });
/** Una cifra que falta queda vacía, no en cero: así se ve en el archivo que nadie la ha puesto. */
const cifra = (n: number | null | undefined): Celda | undefined => (n === null || n === undefined ? undefined : { numero: n });
const formula = (f: string, valor: number): Celda => ({ formula: f, valor });
const sinVacias = (celdas: Record<string, Celda | undefined>) =>
  Object.fromEntries(Object.entries(celdas).filter((e): e is [string, Celda] => e[1] !== undefined));

const mayusculas = (t: string) => t.toLocaleUpperCase("es-CO");
const ANCHO_CONCEPTO = 54;

/** Filas de la plantilla en cada hoja. */
const MOLDE = {
  presupuesto: {
    titulo: 1,
    vacia: 2,
    encabezado: 3,
    primerItem: 4,
    item: 5,
    subtotal: 13,
    encabezadoTransversales: 18,
    gerencia: 19,
    polizas: 20,
    fiducia: 21,
    interventoria: 22,
    contingente: 23,
    subtotalTransversales: 24,
    subtotalGeneral: 25,
    gmf: 26,
    total: 27,
    cierre: 28,
  },
  gerencia: { titulo: 2, encabezado: 3, integrante: 4, subtotal: 10, factor: 11, personal: 12, encabezadoGastos: 13, logisticos: 14, administracion: 15, subtotalGeneral: 16, iva: 17, total: 18 },
  interventoria: { titulo: 2, encabezado: 3, integrante: 4, subtotal: 12, factor: 13, personal: 14, encabezadoGastos: 15, logisticos: 16, administracion: 17, utilidad: 18, subtotalGeneral: 19, iva: 20, total: 21 },
} as const;

/** La hoja Gerencia o Interventoría y la fila de su total, que la hoja principal suma. */
function hojaEquipo(
  tipo: "gerencia" | "interventoria",
  nombre: string,
  equipo: EquipoCosteado | null,
  calculado: EquipoCalculado | null,
): { filas: FilaNueva[]; combinadas: string[]; filaTotal: number } {
  const m = MOLDE[tipo];
  const filas: FilaNueva[] = [{ molde: null }];
  const agregar = (fila: FilaNueva) => filas.push(fila) && filas.length;
  const titulo = tipo === "gerencia" ? "GERENCIA" : "INTERVENTORÍA";
  const combinadas: string[] = [];

  const filaTitulo = agregar({ molde: m.titulo, celdas: { B: texto(`${titulo} - ${mayusculas(nombre)}`) } });
  combinadas.push(`B${filaTitulo}:I${filaTitulo}`);
  agregar({ molde: m.encabezado, conservar: true });

  const integrantes = equipo?.integrantes ?? [];
  const primera = filas.length + 1;
  (integrantes.length ? integrantes : [null]).forEach((integrante, i) => {
    const n = filas.length + 1;
    agregar({
      molde: m.integrante,
      alto: integrante ? Math.max(27, altoPara([integrante.perfil], 31)) : undefined,
      celdas: sinVacias({
        B: texto(`1.${i + 1}`),
        C: integrante ? texto(integrante.rol) : undefined,
        D: integrante ? texto(integrante.perfil) : undefined,
        E: texto("Mes"),
        F: cifra(integrante?.dedicacion),
        G: cifra(integrante?.valorMensual),
        H: cifra(integrante?.meses),
        I: formula(`F${n}*G${n}*H${n}`, calculado?.integrantes[i] ?? 0),
      }),
    });
  });
  const ultima = filas.length;

  const subtotal = agregar({ molde: m.subtotal, conservar: true, celdas: { I: formula(`SUM(I${primera}:I${ultima})`, calculado?.subtotalPersonal ?? 0) } });
  const factor = agregar({ molde: m.factor, conservar: true, celdas: sinVacias({ I: cifra(equipo?.factorMultiplicador) }) });
  const personal = agregar({ molde: m.personal, conservar: true, celdas: { I: formula(`(I${subtotal}*I${factor})`, calculado?.totalPersonal ?? 0) } });
  for (const f of [subtotal, factor, personal]) combinadas.push(`D${f}:H${f}`);
  agregar({ molde: m.encabezadoGastos, conservar: true });

  const logisticos = filas.length + 1;
  agregar({
    molde: m.logisticos,
    conservar: true,
    celdas: sinVacias({
      D: equipo?.logisticos.concepto ? texto(equipo.logisticos.concepto) : undefined,
      E: texto("Global"),
      G: cifra(equipo?.logisticos.valorUnitario),
      H: cifra(equipo?.logisticos.cantidad),
      I: formula(`G${logisticos}*H${logisticos}`, calculado?.logisticos ?? 0),
    }),
  });

  let subtotalGeneral: number;
  if (tipo === "gerencia") {
    const administracion = agregar({
      molde: MOLDE.gerencia.administracion,
      conservar: true,
      celdas: sinVacias({
        H: cifra(equipo?.porcentajeAdministracion),
        I: formula(`+(I${personal}+I${logisticos})*H${logisticos + 1}`, calculado?.administracion ?? 0),
      }),
    });
    combinadas.push(`B${logisticos}:B${administracion}`);
    subtotalGeneral = agregar({
      molde: MOLDE.gerencia.subtotalGeneral,
      conservar: true,
      celdas: { I: formula(`I${personal}+I${logisticos}+I${administracion}`, calculado?.subtotal ?? 0) },
    });
  } else {
    const administracion = agregar({
      molde: MOLDE.interventoria.administracion,
      conservar: true,
      celdas: sinVacias({ H: cifra(equipo?.porcentajeAdministracion), I: formula(`I${personal}*H${logisticos + 1}`, calculado?.administracion ?? 0) }),
    });
    const utilidad = agregar({
      molde: MOLDE.interventoria.utilidad,
      conservar: true,
      celdas: sinVacias({ H: cifra(equipo?.porcentajeUtilidad), I: formula(`I${personal}*H${administracion + 1}`, calculado?.utilidad ?? 0) }),
    });
    combinadas.push(`B${logisticos}:B${utilidad}`);
    subtotalGeneral = agregar({
      molde: MOLDE.interventoria.subtotalGeneral,
      conservar: true,
      celdas: { I: formula(`I${personal}+I${logisticos}+I${administracion}+I${utilidad}`, calculado?.subtotal ?? 0) },
    });
  }
  const iva = agregar({ molde: m.iva, conservar: true, celdas: { I: formula(`I${subtotalGeneral}*19%`, calculado?.iva ?? 0) } });
  const total = agregar({ molde: m.total, conservar: true, celdas: { I: formula(`I${subtotalGeneral}+I${iva}`, calculado?.total ?? 0) } });
  for (const f of [subtotalGeneral, iva, total]) combinadas.push(`D${f}:H${f}`);
  return { filas, combinadas, filaTotal: total };
}

/** La suma de unas filas de la columna I, con las seguidas en un solo rango. */
function sumaDeFilas(filas: number[]): string {
  const rangos: [number, number][] = [];
  for (const f of filas) {
    const ultimo = rangos.at(-1);
    if (ultimo && ultimo[1] === f - 1) ultimo[1] = f;
    else rangos.push([f, f]);
  }
  return rangos.map(([a, b]) => (a === b ? `I${a}` : `SUM(I${a}:I${b})`)).join("+");
}

/** Referencia a una celda de otra hoja, con comillas si el nombre lo pide. */
const deHoja = (hoja: string, celda: string) => (/^[A-Za-z_][\w.]*$/.test(hoja) ? `${hoja}!${celda}` : `'${hoja}'!${celda}`);

export async function libroPresupuesto(plantilla: Uint8Array, { nombre, presupuesto }: { nombre: string; presupuesto: Presupuesto }) {
  const libro = await abrirLibro(plantilla);
  const calculado = calcularPresupuesto(presupuesto);

  const gerencia = hojaEquipo("gerencia", nombre, presupuesto.gerencia, calculado.gerencia);
  const interventoria = hojaEquipo("interventoria", nombre, presupuesto.interventoria, calculado.interventoria);
  libro.escribirHoja(HOJA_GERENCIA, rehacerHoja(await libro.hoja(HOJA_GERENCIA), gerencia.filas, gerencia.combinadas));
  libro.escribirHoja(HOJA_INTERVENTORIA, rehacerHoja(await libro.hoja(HOJA_INTERVENTORIA), interventoria.filas, interventoria.combinadas));

  const m = MOLDE.presupuesto;
  const filas: FilaNueva[] = [];
  const agregar = (fila: FilaNueva) => filas.push(fila) && filas.length;
  const combinadas = ["E2:H2"];

  const titulo = agregar({ molde: m.titulo, celdas: { A: texto(`PRESUPUESTO OXI - ${mayusculas(nombre)}`) } });
  combinadas.push(`A${titulo}:I${titulo}`);
  agregar({ molde: m.vacia });

  const subtotales: number[] = [];
  const filasObra: number[] = [];
  calculado.componentes.forEach((componente, k) => {
    agregar({ molde: m.encabezado, conservar: true, celdas: { A: texto(`Componente ${k + 1}`) } });
    const primera = filas.length + 1;
    const partidas = componente.partidas.length ? componente.partidas : [null];
    partidas.forEach((p, j) => {
      const n = filas.length + 1;
      if (p?.llevaAiu) filasObra.push(n);
      agregar({
        molde: j === 0 ? m.primerItem : m.item,
        alto: Math.max(14.4, altoPara([p?.concepto ?? ""], ANCHO_CONCEPTO), j === 0 ? altoPara([componente.nombre], 45) / partidas.length : 0),
        celdas: sinVacias({
          A: j === 0 ? texto(componente.nombre) : undefined,
          B: texto(`${k + 1}.${j + 1}`),
          C: p ? texto(p.concepto) : undefined,
          D: p ? texto(p.unidad) : undefined,
          E: cifra(p?.valorUnitario),
          F: p && !p.aplicaIva ? { numero: 0 } : formula(`E${n}*19%`, p?.iva ?? 0),
          G: p?.flete ? { numero: p.flete } : undefined,
          H: cifra(p?.cantidad),
          I: formula(`(E${n}+F${n})*H${n}+G${n}`, p?.total ?? 0),
        }),
      });
    });
    const subtotal = agregar({
      molde: m.subtotal,
      celdas: { B: texto(`Subtotal Componente ${k + 1}`), I: formula(`SUM(I${primera}:I${filas.length})`, componente.subtotal) },
    });
    subtotales.push(subtotal);
    combinadas.push(`A${primera}:A${subtotal}`, `B${subtotal}:H${subtotal}`);
  });

  if (calculado.aiu) {
    const { aiu } = calculado;
    agregar({ molde: m.encabezado, conservar: true, celdas: { A: texto("Obra") } });
    const primera = filas.length + 1;
    const base = sumaDeFilas(filasObra);
    const numero = calculado.componentes.length + 1;
    const partes = [
      ["Administración", presupuesto.aiu?.administracion, aiu.administracion],
      ["Imprevistos", presupuesto.aiu?.imprevistos, aiu.imprevistos],
      ["Utilidad", presupuesto.aiu?.utilidad, aiu.utilidad],
    ] as const;
    partes.forEach(([concepto, tasa, valor], j) => {
      const n = filas.length + 1;
      agregar({
        molde: m.contingente,
        celdas: sinVacias({
          A: j === 0 ? texto("Administración, imprevistos y utilidad (AIU)") : undefined,
          B: texto(`${numero}.${j + 1}`),
          C: texto(concepto),
          D: texto("Porcentaje"),
          E: formula(base, aiu.base),
          H: cifra(tasa),
          I: formula(`E${n}*H${n}`, valor),
        }),
      });
    });
    const iva = filas.length + 1;
    agregar({
      molde: m.contingente,
      celdas: {
        B: texto(`${numero}.4`),
        C: texto("IVA sobre la utilidad"),
        D: texto("Porcentaje"),
        E: formula(`I${iva - 1}`, aiu.utilidad),
        H: { numero: TARIFA_IVA },
        I: formula(`E${iva}*H${iva}`, aiu.iva),
      },
    });
    const subtotal = agregar({ molde: m.subtotal, celdas: { B: texto("Subtotal AIU de la obra"), I: formula(`SUM(I${primera}:I${iva})`, aiu.total) } });
    subtotales.push(subtotal);
    combinadas.push(`A${primera}:A${subtotal}`, `B${subtotal}:H${subtotal}`);
  }

  const directos = subtotales.length ? subtotales.map((f) => `I${f}`).join("+") : "0";
  agregar({ molde: m.encabezadoTransversales, conservar: true });
  // La plantilla los trae fijos en 3.1 a 3.5, y chocaban con un tercer componente o con el AIU.
  const numeroTransversales = calculado.componentes.length + (calculado.aiu ? 2 : 1);
  const itemTransversal = (k: number) => texto(`${numeroTransversales}.${k}.`);

  const totalGerencia = calculado.gerencia?.total ?? 0;
  const filaGerencia = filas.length + 1;
  agregar({
    molde: m.gerencia,
    conservar: true,
    celdas: {
      B: itemTransversal(1),
      E: formula(`+I${filaGerencia}/1.19`, totalGerencia / (1 + TARIFA_IVA)),
      F: formula(`+E${filaGerencia}*0.19`, (totalGerencia / (1 + TARIFA_IVA)) * TARIFA_IVA),
      I: presupuesto.gerencia ? formula(`+${deHoja(HOJA_GERENCIA, `I${gerencia.filaTotal}`)}`, totalGerencia) : { numero: 0 },
    },
  });
  const filaPolizas = filas.length + 1;
  agregar({
    molde: m.polizas,
    conservar: true,
    celdas: sinVacias({
      B: itemTransversal(2),
      E: cifra(presupuesto.polizas?.valor),
      F: formula(`E${filaPolizas}*19%`, calculado.polizas.iva),
      I: formula(`E${filaPolizas}+F${filaPolizas}`, calculado.polizas.total),
    }),
  });
  const filaFiducia = filas.length + 1;
  agregar({
    molde: m.fiducia,
    conservar: true,
    celdas: sinVacias({
      B: itemTransversal(3),
      E: cifra(presupuesto.encargoFiduciario?.valorMensual),
      H: cifra(presupuesto.encargoFiduciario?.meses),
      I: formula(`E${filaFiducia}*H${filaFiducia}`, calculado.encargoFiduciario),
    }),
  });
  const totalInterventoria = calculado.interventoria?.total ?? 0;
  const filaInterventoria = filas.length + 1;
  agregar({
    molde: m.interventoria,
    conservar: true,
    celdas: {
      B: itemTransversal(4),
      E: formula(`+I${filaInterventoria}/1.19`, totalInterventoria / (1 + TARIFA_IVA)),
      F: formula(`E${filaInterventoria}*0.19`, (totalInterventoria / (1 + TARIFA_IVA)) * TARIFA_IVA),
      I: presupuesto.interventoria
        ? formula(`+${deHoja(HOJA_INTERVENTORIA, `I${interventoria.filaTotal}`)}`, totalInterventoria)
        : { numero: 0 },
    },
  });
  const filaContingente = filas.length + 1;
  agregar({
    molde: m.contingente,
    conservar: true,
    celdas: {
      B: itemTransversal(5),
      E: formula(directos, calculado.costosDirectos),
      H: { numero: presupuesto.porcentajeContingente },
      I: formula(`(${directos})*H${filaContingente}`, calculado.contingente),
    },
  });
  const transversales = agregar({
    molde: m.subtotalTransversales,
    conservar: true,
    celdas: { I: formula(`+SUM(I${filaGerencia}:I${filaContingente})`, calculado.subtotalTransversales) },
  });
  const general = agregar({
    molde: m.subtotalGeneral,
    conservar: true,
    celdas: { I: formula(`+${directos}+I${transversales}`, calculado.subtotalGeneral) },
  });
  const gmf = agregar({ molde: m.gmf, conservar: true, celdas: { I: formula(`+I${general}*${TARIFA_GMF}`, calculado.gmf) } });
  const total = agregar({ molde: m.total, conservar: true, celdas: { I: formula(`I${general}+I${gmf}`, calculado.total) } });
  combinadas.push(`A${filaGerencia}:A${total}`);
  for (const f of [transversales, general, gmf, total]) combinadas.push(`B${f}:H${f}`);
  agregar({ molde: m.cierre });

  libro.escribirHoja(HOJA_PRESUPUESTO, rehacerHoja(await libro.hoja(HOJA_PRESUPUESTO), filas, combinadas));
  return cerrarLibro(libro.zip);
}
