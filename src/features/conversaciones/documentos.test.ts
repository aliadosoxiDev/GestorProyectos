import { describe, expect, it } from "vitest";
import { sinEnlacesDocumento } from "./documentos";

const ARCHIVO = "11111111-1111-4111-8111-111111111111-informe.pdf";
const URL = `/api/documentos-hugo/personal/${ARCHIVO}`;

describe("sinEnlacesDocumento", () => {
  it("quita el enlace que solo lleva el nombre del archivo y conserva los demás", () => {
    const suelto = "25b75c2b-db25-4f3b-a341-ef33fc1f83eb-plegable-para-rectores.pdf";
    expect(sinEnlacesDocumento(`Listo:\n\n**[Plegable](${suelto})**\n\nVer [la ficha](${suelto}) y [la norma](https://www.art.gov.co/norma.pdf).`)).toBe(
      "Listo:\n\nVer la ficha y [la norma](https://www.art.gov.co/norma.pdf).",
    );
  });

  it("quita las líneas que solo tienen el enlace, con o sin viñeta", () => {
    expect(sinEnlacesDocumento(`Listo.\n\n[Descargar informe.pdf](${URL})\n- [Descargar informe.pdf](${URL}).`)).toBe("Listo.");
  });

  it("deja el texto del enlace cuando va dentro de una frase", () => {
    expect(sinEnlacesDocumento(`Revisa [el informe anterior](${URL}) y luego la ficha.`)).toBe("Revisa el informe anterior y luego la ficha.");
  });

  it("no toca otros enlaces", () => {
    const texto = "Fuente: [DNP](https://www.dnp.gov.co/mga).";
    expect(sinEnlacesDocumento(texto)).toBe(texto);
  });
});
