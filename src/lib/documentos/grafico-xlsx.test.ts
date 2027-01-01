import { describe, expect, it } from "vitest";
import { svgDeGrafico, type LeerRango } from "./grafico-xlsx";
import { leerTema, parsearXml } from "./ooxml";

const dibujar = (area: string, { leerRango = () => null, resto = "" }: { leerRango?: LeerRango; resto?: string } = {}) =>
  svgDeGrafico(parsearXml(`<c:chartSpace><c:chart><c:plotArea>${area}</c:plotArea>${resto}</c:chart></c:chartSpace>`), { ancho: 480, alto: 288, tema: leerTema(null), leerRango });
const copia = (tipo: "str" | "num", valores: (string | number)[]) =>
  `<c:${tipo}Ref><c:f>Datos!$A$1</c:f><c:${tipo}Cache><c:ptCount val="${valores.length}"/>${valores.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("")}</c:${tipo}Cache></c:${tipo}Ref>`;
const serie = (nombre: string, valores: number[], extra = "") =>
  `<c:ser><c:tx>${copia("str", [nombre])}</c:tx>${extra}<c:cat>${copia("str", ["Pereira", "Guática"])}</c:cat><c:val>${copia("num", valores)}</c:val></c:ser>`;
const altos = (svg: string) => [...svg.matchAll(/<rect [^>]*height="([\d.]+)" fill="#(?!fff)/g)].map((m) => Number(m[1]));

describe("svgDeGrafico", () => {
  it("dibuja columnas proporcionales a sus valores, con color, título y nombres escapados", () => {
    const relleno = '<c:spPr><a:solidFill><a:srgbClr val="0E7490"/></a:solidFill></c:spPr>';
    const svg = dibujar(`<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${serie("Sedes &lt;b&gt;", [10, 20], relleno)}</c:barChart>`);
    const [a, b] = altos(svg);
    expect(b / a).toBeCloseTo(2, 1);
    expect(svg).toContain('fill="#0E7490"');
    expect(svg).toContain("Guática");
    expect(svg).toContain("Sedes &#60;b&#62;");
    expect(svg).not.toContain("<b>");
  });

  it("apila las series una sobre otra", () => {
    const svg = dibujar(`<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/>${serie("A", [10, 10])}${serie("B", [10, 10])}</c:barChart>`);
    const cajas = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#(?!fff)/g)].map((m) => m.slice(1).map(Number));
    expect(cajas).toHaveLength(4);
    expect(cajas[2][0]).toBe(cajas[0][0]);
    expect(cajas[2][1] + cajas[2][2]).toBeCloseTo(cajas[0][1], 0);
  });

  it("lee las celdas si la gráfica no guarda copia de sus datos", () => {
    const leerRango: LeerRango = (r) => (r === "Datos!$A$1:$A$2" ? ["Sí", "No"] : r === "Datos!$B$1:$B$2" ? [3, 1] : null);
    const svg = dibujar("<c:pieChart><c:ser><c:cat><c:strRef><c:f>Datos!$A$1:$A$2</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>Datos!$B$1:$B$2</c:f></c:numRef></c:val></c:ser></c:pieChart>", { leerRango, resto: "<c:legend/>" });
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(svg).toContain(">Sí</text>");
  });

  it("dice que no la dibuja si es de un tipo que no conoce", () => {
    expect(dibujar(`<c:radarChart>${serie("A", [1, 2])}</c:radarChart>`)).toContain("abrir el archivo en Excel");
  });

  it("prefiere los datos actuales de las celdas sobre la copia vieja cuando el rango interno se lee completo", () => {
    const numConCopiaVieja =
      '<c:numRef><c:f>Resumen!$B$2:$B$3</c:f><c:numCache><c:formatCode>0%</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>0.5</c:v></c:pt><c:pt idx="1"><c:v>0.5</c:v></c:pt></c:numCache></c:numRef>';
    const catConCopiaVieja =
      '<c:strRef><c:f>Resumen!$A$2:$A$3</c:f><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>Vieja 1</c:v></c:pt><c:pt idx="1"><c:v>Vieja 2</c:v></c:pt></c:strCache></c:strRef>';
    const leerRango: LeerRango = (r) =>
      r === "Resumen!$B$2:$B$3" ? [0.25, 0.75] : r === "Resumen!$A$2:$A$3" ? ["Actual 1", "Actual 2"] : null;
    const svg = dibujar(
      `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Avance</c:v></c:tx><c:cat>${catConCopiaVieja}</c:cat><c:val>${numConCopiaVieja}</c:val></c:ser></c:barChart>`,
      { leerRango },
    );
    const [a, b] = altos(svg);
    expect(b / a).toBeCloseTo(3, 1);
    expect(svg).toContain("Actual 2");
    expect(svg).not.toContain("Vieja 2");
    expect(svg).toContain("%");
  });

  it("conserva la copia guardada si el rango no se pudo leer y queda vacía si las celdas se vaciaron", () => {
    const grafica = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${serie("Sedes", [10, 30])}</c:barChart>`;
    const [a, b] = altos(dibujar(grafica, { leerRango: () => null }));
    expect(b / a).toBeCloseTo(3, 1);
    const vacia = dibujar(grafica, { leerRango: () => [null, null] });
    expect(altos(vacia)).toHaveLength(0);
    expect(vacia).toContain("Gráfica sin datos");
  });
});
