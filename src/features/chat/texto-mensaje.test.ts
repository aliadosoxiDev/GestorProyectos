import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { textoDe } from "./texto-mensaje";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

const mensaje = (parts: UIMessage["parts"]): UIMessage => ({ id: "m1", role: "assistant", parts });

describe("textoDe", () => {
  it("muestra lo que Hugo propuso en la última versión del documento", () => {
    const parte = (toolCallId: string, propuesto?: string[]) =>
      ({ type: "tool-generarDocumento", toolCallId, state: "output-available", input: {}, output: { archivos: [{ carpeta: "personal", archivo: `${UUID_1}-carta.pdf` }], propuesto } }) as UIMessage["parts"][number];
    expect(textoDe(mensaje([parte("t1", ["Póliza"]), parte("t2", ["Plazo de 5 días"]), { type: "text", text: "Lista." }]))).toMatch(/^Lista\.\n\n\*\*Esto lo propuse yo[^]*- Plazo de 5 días\n[^]*Descargar/);
    expect(textoDe(mensaje([parte("t1"), { type: "text", text: "Lista." }]))).not.toContain("propuse");
  });

  it("evita duplicar enlaces que Hugo escribió en el texto cuando generó documentos", () => {
    const pdf = `${UUID_1}-ficha.pdf`;
    const docx = `${UUID_1}-ficha.docx`;
    const resultado = textoDe(
      mensaje([
        {
          type: "tool-editarDocumento",
          toolCallId: "t1",
          state: "output-available",
          input: {},
          output: {
            archivos: [
              { carpeta: "personal", archivo: pdf },
              { carpeta: "personal", archivo: docx },
            ],
          },
        } as UIMessage["parts"][number],
        {
          type: "text",
          text: [
            "Ficha actualizada en PDF y Word.",
            "",
            `[Descargar ficha.pdf](/api/documentos-hugo/personal/${pdf})`,
            "",
            `[Descargar ficha.docx](/api/documentos-hugo/personal/${docx})`,
          ].join("\n"),
        },
      ]),
    );

    expect(resultado).toBe(
      [
        "Ficha actualizada en PDF y Word.",
        `[Descargar ficha.pdf](/api/documentos-hugo/personal/${pdf})`,
        `[Descargar ficha.docx](/api/documentos-hugo/personal/${docx})`,
      ].join("\n\n"),
    );
  });

  it("al corregir un diseño quita la versión anterior aunque cambie el título", () => {
    const latex = (herramienta: string, archivo: string, input: object) =>
      ({ type: `tool-${herramienta}`, toolCallId: archivo, state: "output-available", input, output: { archivos: [{ carpeta: "personal", archivo }], paginas: 1 } }) as UIMessage["parts"][number];
    const [viejo, nuevo] = [`${UUID_1}-afiche.pdf`, `${UUID_2}-plegable.pdf`];
    const enlace = (a: string) => `(/api/documentos-hugo/personal/${a})`;
    const corregido = textoDe(mensaje([latex("generarLatex", viejo, {}), latex("editarLatex", nuevo, { archivo: "borrador" })]));
    expect(corregido).toContain(enlace(nuevo));
    expect(corregido).not.toContain(viejo);
    const dos = textoDe(mensaje([latex("generarLatex", viejo, {}), latex("generarLatex", nuevo, {})]));
    expect(dos).toContain(enlace(viejo));
    expect(dos).toContain(enlace(nuevo));
  });

  it("deja solo la última versión si Hugo rehízo el mismo documento en el turno", () => {
    const viejo = `${UUID_1}-ficha.pdf`;
    const nuevo = `${UUID_2}-ficha.pdf`;
    const resultado = textoDe(
      mensaje([
        {
          type: "tool-generarDocumento",
          toolCallId: "t1",
          state: "output-available",
          input: {},
          output: { archivos: [{ carpeta: "personal", archivo: viejo }] },
        } as UIMessage["parts"][number],
        {
          type: "tool-editarDocumento",
          toolCallId: "t2",
          state: "output-available",
          input: {},
          output: { archivos: [{ carpeta: "personal", archivo: nuevo }] },
        } as UIMessage["parts"][number],
        { type: "text", text: "Listo." },
      ]),
    );

    expect(resultado).toBe(`Listo.\n\n[Descargar ficha.pdf](/api/documentos-hugo/personal/${nuevo})`);
  });
});
