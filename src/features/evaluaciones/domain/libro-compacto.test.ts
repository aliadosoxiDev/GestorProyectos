import { expect, it } from "vitest";
import { compactarEntradas, compactarLibro, textoParaEvaluar } from "./libro-compacto";

const pestana = (nombre: string, filas: number, fila = "Código | Producto | Precio unitario | Región") =>
  `## Hoja: ${nombre}\n${fila}\n${"1001 | Mesa | 350.000 | Región 1\n".repeat(filas).trimEnd()}`;

/** Como el simulador del Acuerdo Marco: listas, la cotización y el catálogo. */
const libro = [
  pestana("Listas", 3_000, "Departamento | Municipio | Zona"),
  pestana("Cotizacion", 40, "No. | Item | Cantidad | Valor"),
  pestana("Segmento 1", 30_000) + "\n[Hoja recortada: se leyeron las primeras 5.000 de 100.000 filas. No supongas el contenido del resto.]",
  pestana("ResumenCotizacion", 10, "Concepto | Valor"),
  pestana("Validaciones", 5, "Etapa | Celda | Mensaje"),
].join("\n\n");

it("deja intacto un libro que cabe", () => {
  const corto = pestana("Presupuesto", 100);
  expect(compactarLibro(corto)).toEqual({ texto: corto, resumidas: 0 });
});

it("resume las pestañas más grandes y pone primero la cotización", () => {
  const { texto, resumidas } = compactarLibro(libro, 150_000);
  expect(resumidas).toBe(1);
  expect(texto.length).toBeLessThanOrEqual(150_000);
  expect(texto.indexOf("## Hoja: ResumenCotizacion")).toBeLessThan(texto.indexOf("## Hoja: Cotizacion"));
  expect(texto.indexOf("## Hoja: Cotizacion")).toBeLessThan(texto.indexOf("## Hoja: Validaciones"));
  expect(texto.indexOf("## Hoja: Validaciones")).toBeLessThan(texto.indexOf("## Hoja: Listas"));
  expect(texto).toMatch(/## Hoja: Segmento 1\n\[Pestaña resumida para la evaluación: [\d.]+ caracteres y 100\.000 filas\. Encabezado: Código \| Producto/);
  expect(texto).toContain("La más grande va resumida");
  expect(texto).not.toContain("1001 | Mesa".repeat(2));
});

it("resume varias si una no basta, de la mayor a la menor", () => {
  const { texto, resumidas } = compactarLibro(libro, 10_000);
  expect(resumidas).toBe(2);
  expect(texto).toContain("Las 2 más grandes van resumidas");
  expect(texto).toMatch(/## Hoja: Listas\n\[Pestaña resumida/);
  expect(texto).toContain("No. | Item | Cantidad | Valor");
});

it("solo compacta hojas de cálculo y marca las entradas compactadas", () => {
  expect(textoParaEvaluar({ nombre: "informe.pdf", mimeType: "application/pdf" }, libro + "x".repeat(300_000)).resumidas).toBe(0);
  const grande = libro + "\n\n" + pestana("Segmento 2", 20_000);
  const { entradas, compactadas } = compactarEntradas([
    { nombre: "232.amp-conectividad4g.xlsb", mimeType: "application/octet-stream", extraido: { texto: grande } },
    { nombre: "acta.docx", mimeType: "application/msword", extraido: { texto: "acta" } },
  ]);
  expect(compactadas).toEqual([true, false]);
  expect(entradas[0].extraido.texto!.length).toBeLessThan(300_000);
  expect(entradas[1].extraido.texto).toBe("acta");
});
