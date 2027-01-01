import { describe, expect, it } from "vitest";
import { revisarLibro } from "./revision-de-libro";
import { cronograma, hojaDeTexto } from "../../../../test/fixtures/cronograma";

const JULIO = { ano: 2026, mes: 6 };
const NOVIEMBRE = { ano: 2026, mes: 10 };
const GERENCIA = "Inicio y ejecución del contrato de Gerencia (plazo de ejecución: 14 meses)";
/** Como el del 30 de diciembre de 2026: 14 meses desde agosto, 56 casillas. */
const filas = (gerencia: [number, number], tdr: [number, number] = [4, 7]) => [
  { codigo: "1.1", actividad: "Celebración contrato fiducia", barra: null },
  { codigo: "2.1", actividad: "Selección y contratación gerencia de proyecto", barra: [1, 3] as [number, number] },
  { codigo: "2.3", actividad: GERENCIA, barra: gerencia },
  { codigo: "4.3", actividad: "Términos de referencia de proveedores", barra: tdr },
];
const original = [cronograma("CRONOGRAMA", JULIO, filas([4, 59])), hojaDeTexto("CONTROL AJUSTES MEN", ["No.", "Observación"]), hojaDeTexto("Cronograma INICIAL", ["ITEM", "ACTIVIDAD"])];
const otras = original.slice(1);
const corrido = (gerencia: [number, number], tdr: [number, number] = [5, 8]) => [cronograma("CRONOGRAMA", NOVIEMBRE, filas(gerencia, tdr)), ...otras];
const FECHAS = [{ actividad: "2.3", inicio: "2026-12-14" }];

describe("revisarLibro", () => {
  it("nombra las hojas del original que se perdieron", () => {
    expect(revisarLibro(corrido([5, 61]).slice(0, 1), [original], FECHAS).problemas).toEqual(["Al archivo le faltan hojas del original: «CONTROL AJUSTES MEN», «Cronograma INICIAL»."]);
  });

  it("acepta el plazo que llega hasta su día: del 14 de diciembre al 13 de febrero", () => {
    expect(revisarLibro(corrido([5, 61]), [original], FECHAS)).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [] });
  });

  it("nota la barra que se quedó en enero, con o sin fecha declarada", () => {
    expect(revisarLibro(corrido([5, 59]), [original]).problemas).toEqual([expect.stringContaining("Ese plazo termina entre el 7 de febrero de 2028 y el 13 de febrero de 2028.")]);
    expect(revisarLibro(corrido([5, 59]), [original], FECHAS).problemas.join()).toContain("termina el 13 de febrero de 2028, que es la semana 2 de febrero de 2028, y su barra termina en la semana 4 de enero de 2028.");
  });

  it("nota que solo se cambiaron los nombres de los meses", () => {
    // La barra mide 14 meses, pero desde el 1 de diciembre: sin la fecha declarada no se sabría.
    expect(revisarLibro(corrido([4, 59]), [original]).problemas).toEqual([]);
    expect(revisarLibro(corrido([4, 59]), [original]).porDeclarar).toHaveLength(1);
    expect(revisarLibro(corrido([4, 59]), [original], FECHAS).problemas).toHaveLength(2);
  });

  it("dice qué actividades quedaron más cortas, sin impedir la entrega", () => {
    expect(revisarLibro(corrido([5, 61], [5, 7]), [original], FECHAS)).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: ["«4.3 Términos de referencia de proveedores» pasó de 4 a 3 casillas."] });
  });

  it("avisa qué quedó antes de contratar a su responsable, si en el original no era así", () => {
    const aviso = "Empiezan antes que «2.3 Inicio y ejecución del contrato de Gerencia (plazo de eje...», que es el plazo más largo de su responsable, y en el original no: «4.3 Términos de referencia de proveedores».";
    expect(revisarLibro(corrido([5, 61], [4, 7]), [original], FECHAS).cambios).toEqual([aviso]);
    // La contratación ya iba antes que la ejecución.
    expect(revisarLibro(corrido([5, 61], [6, 9]), [original], FECHAS).cambios).toEqual([]);
  });

  it("no mide contra las semanas un resumen que tiene su propia cuadrícula", () => {
    const conResumen = (h: ReturnType<typeof corrido>, texto: string) => h.map((x, i) => (i ? x : { ...x, filas: [...x.filas, ...cronograma("x", JULIO, [{ codigo: texto, actividad: "", barra: [0, 14] }]).filas.slice(3)] }));
    expect(revisarLibro(conResumen(corrido([5, 61]), "PROYECTO (16 MESES)"), [conResumen(original, "PROYECTO (15 MESES)")], FECHAS).problemas).toEqual([]);
  });

  it("no avisa que cambió de largo una barra con el inicio y el fin declarados", () => {
    const tdr = { actividad: "4.3", inicio: "2026-12-14", fin: "2026-12-28" };
    expect(revisarLibro(corrido([5, 61], [5, 7]), [original], [...FECHAS, tdr])).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [] });
  });

  it("dice qué actividades perdieron la barra al empezar el calendario más tarde", () => {
    const sin = corrido([5, 61]).map((h, i) => (i ? h : cronograma("CRONOGRAMA", NOVIEMBRE, filas([5, 61], [5, 8]).map((f) => (f.codigo === "2.1" ? { ...f, barra: null } : f)))));
    expect(revisarLibro(sin, [original], FECHAS)).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: ["Estas actividades tenían barra en el original y ya no: «2.1 Selección y contratación gerencia de proyecto»."] });
  });

  it("no avisa que perdió la barra un hecho que se declaró antes del primer mes", () => {
    const sin = corrido([5, 61]).map((h, i) => (i ? h : cronograma("CRONOGRAMA", NOVIEMBRE, filas([5, 61], [5, 8]).map((f) => (f.codigo === "2.1" ? { ...f, barra: null } : f)))));
    expect(revisarLibro(sin, [original], [...FECHAS, { actividad: "2.1", inicio: "2026-05-31", fin: "2026-05-31" }]).cambios).toEqual([]);
  });

  it("no pide fechas si las barras no se movieron", () => {
    const conOtroResponsable = original.map((h, i) => (i ? h : { ...h, filas: h.filas.map((f) => f.map((c) => (c.texto === "Gerencia" ? { ...c, texto: "Fiducia" } : c))) }));
    expect(revisarLibro(conOtroResponsable, [original])).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [] });
  });

  it("no le achaca a Hugo una barra que ya venía corta", () => {
    const corto = [cronograma("CRONOGRAMA", JULIO, filas([4, 40])), ...otras];
    expect(revisarLibro(corto, [corto]).problemas).toEqual([]);
  });

  it("avisa si la actividad declarada no existe", () => {
    const r = revisarLibro(corrido([5, 61]), [original], [{ actividad: "9.9", inicio: "2026-12-14" }]);
    // A Hugo se le pide declararla bien. Si no lo hace, el equipo se entera de que esa fecha no se comprobó.
    expect(r).toMatchObject({ problemas: [], porDeclarar: [expect.stringContaining("«9.9»")], sinComprobar: [expect.stringContaining("«9.9»")] });
  });

  it("distingue la barra del fondo cuando la cuadrícula va pintada", () => {
    const pintado = cronograma("CRONOGRAMA", NOVIEMBRE, filas([5, 59]), { fondo: "F2F2F2" });
    expect(revisarLibro([pintado], [], FECHAS).problemas).toHaveLength(2);
    expect(revisarLibro([cronograma("CRONOGRAMA", NOVIEMBRE, filas([5, 61]), { fondo: "F2F2F2" })], [], FECHAS).problemas).toEqual([]);
  });

  it("compara la barra con las fechas que el mismo archivo trae en columnas", () => {
    const hoja = cronograma("CRONOGRAMA", NOVIEMBRE, [{ codigo: "2.1", actividad: "Contratación", barra: [1, 3], inicio: "14/12/2026", fin: "14/12/2026" }, { codigo: "2.2", actividad: "Pólizas", barra: [6, 7], inicio: "15/12/2026", fin: "31/12/2026" }]);
    expect(revisarLibro([hoja], []).problemas).toEqual([expect.stringContaining("empieza el 14 de diciembre de 2026"), expect.stringContaining("termina el 14 de diciembre de 2026")]);
  });

  describe("con las semanas rotuladas por su fecha", () => {
    const LUNES = Date.UTC(2026, 10, 30);
    const semanas = Array.from({ length: 66 }, (_, i) => new Date(LUNES + i * 7 * 86_400_000));
    const con = (rotulo: (d: Date) => string, fin: number) => {
      const c = (texto = "", color: string | null = null) => ({ texto, color });
      const mes = (d: Date) => `${d.toLocaleString("es", { month: "short", timeZone: "UTC" }).slice(0, 3).toUpperCase()}/${String(d.getUTCFullYear()).slice(2)}`;
      const barra = (codigo: string, actividad: string, de: number, a: number) => [c(codigo), c(actividad), c("15/12/2026"), ...semanas.map((_, i) => c("", i >= de && i <= a ? "44546A" : null))];
      return [{ nombre: "CRONOGRAMA", filas: [
        [c("ITEM"), c("ACTIVIDAD"), c("ESTADO (31 dic 2026)"), ...semanas.map((d, i) => c(i && mes(d) === mes(semanas[i - 1]) ? "" : mes(d), "2E75B6"))],
        [c(), c(), c(), ...semanas.map((d, i) => c(rotulo(d), i === 3 ? "FFC000" : "2E75B6"))],
        barra("2.1", "Contratación", 0, 1), barra("2.3", GERENCIA, 2, fin), barra("4.3", "Términos", 2, 5),
      ] }];
    };
    const dos = (n: number) => String(n).padStart(2, "0");
    it.each([
      ["17/08", (d: Date) => `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}`],
      ["solo el día", (d: Date) => String(d.getUTCDate())],
      ["el número interno de Excel", (d: Date) => String(d.getTime() / 86_400_000 + 25_569)],
    ])("lee %s", (_, rotulo) => {
      // El 13 de febrero de 2028 cae en la semana del 7, la casilla 62.
      expect(revisarLibro(con(rotulo, 62), [], FECHAS)).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [] });
      expect(revisarLibro(con(rotulo, 58), [], FECHAS).problemas.join()).toContain("que es la semana del 7 de febrero de 2028, y su barra termina en la semana del 10 de enero de 2028");
    });

    it("dice que no pudo comprobar si las semanas no son las del mes", () => {
      const r = revisarLibro(con((d) => `${dos(d.getUTCDate())}/${dos(((d.getUTCMonth() + 6) % 12) + 1)}`, 62), [], FECHAS);
      expect(r).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [expect.stringContaining("No pude comprobar las barras")] });
    });
  });

  it("nota el año equivocado de un mes y el cronograma sin barras", () => {
    const [hoja] = corrido([5, 61]);
    const malo = { ...hoja, filas: hoja.filas.map((f) => f.map((c) => (c.texto === "MES 2 (ENE/27)" ? { ...c, texto: "MES 2 (ENE/26)" } : c))) };
    expect(revisarLibro([malo, ...otras], [original], FECHAS).problemas).toEqual([expect.stringContaining("después de «MES 1 (DIC/26)» sigue «MES 2 (ENE/26)»")]);
    const vacio = { ...hoja, filas: hoja.filas.map((f) => f.map((c) => ({ ...c, color: null }))) };
    expect(revisarLibro([vacio, ...otras], [original], FECHAS).problemas).toEqual([expect.stringContaining("no tiene barras")]);
  });

  it("no compara un cuadro nuevo con el libro de donde salieron sus datos", () => {
    const listado = (nombre: string) => ({ nombre, filas: Array.from({ length: 9 }, (_, i) => [`${i}`, `Sede ${i}`].map((texto) => ({ texto, color: null }))) });
    expect(revisarLibro([listado("Cruce")], [[listado("Sedes"), ...otras]])).toEqual({ problemas: [], porDeclarar: [], sinComprobar: [], cambios: [] });
  });
});
