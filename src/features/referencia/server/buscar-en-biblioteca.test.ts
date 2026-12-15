import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { buscarEnBiblioteca } from "./buscar-en-biblioteca";
import { piezasConsultables } from "./consulta-referencia";
import { ANEXO_1, INDICE } from "./referencia";

const pieza = (id: string) => ({ id, titulo: id, version: null });
const buscar = (textos: { pieza: ReturnType<typeof pieza>; texto: string }[], consulta: string) =>
  buscarEnBiblioteca(textos, consulta, { vectorizar: null });

describe("buscarEnBiblioteca", () => {
  it("encuentra sin tildes, da la página, el `desde` para leer y la huella", async () => {
    const texto = ["[Página 10]", "otra cosa", "[Página 11]", "Certificado de uso del suelo expedido", "por planeación."].join("\n");
    const { motor, resultados: [r] } = await buscar([{ pieza: pieza("a"), texto }], "certificado uso del suelo");
    expect(motor).toBe("local");
    expect(r.documento).toBe("a");
    expect(r.pagina).toBe(11);
    expect(r.fragmento).toContain("Certificado de uso del suelo");
    expect(texto.slice(r.desde)).toContain("Certificado");
    expect(r.huella).toBe(huellaTexto(texto));
  });

  it("encuentra términos afines aunque no estén las palabras pedidas", async () => {
    const textos = [
      { pieza: pieza("dotacion"), texto: "La dotación de mobiliario institucional incluye escritorios." },
      { pieza: pieza("vias"), texto: "La estructura del pavimento se diseña con el tránsito esperado." },
    ];
    const { resultados } = await buscar(textos, "pupitres para colegios");
    expect(resultados[0].documento).toBe("dotacion");
  });

  it("prefiere la palabra poco común a la que aparece en todos los fragmentos", async () => {
    const textos = [
      { pieza: pieza("a"), texto: "El proyecto debe cumplir el proyecto del proyecto." },
      { pieza: pieza("b"), texto: "El proyecto reconoce imprevistos hasta un máximo." },
      { pieza: pieza("c"), texto: "Proyecto con cronograma." },
    ];
    const { resultados } = await buscar(textos, "imprevistos del proyecto");
    expect(resultados[0].documento).toBe("b");
  });

  it("encuentra los requisitos sectoriales reales en la biblioteca", async () => {
    const piezas = piezasConsultables(INDICE, "chat", "oxi_reconstruccion");
    const textos = piezas.map((p) => ({ pieza: p, texto: readFileSync(path.join(process.cwd(), "contenido/referencia", p.ruta), "utf8") }));
    const { resultados } = await buscarEnBiblioteca(textos, "infraestructura educativa", { vectorizar: null });
    expect(resultados.some((x) => x.documento === `${ANEXO_1}/04-educacion-publica`)).toBe(true);
  });

  it("sin coincidencias avisa en vez de devolver resultados", async () => {
    const r = await buscar([{ pieza: pieza("a"), texto: "Cronograma de obra." }], "fiducia");
    expect(r.encontrados).toBe(0);
    expect(r.aviso).toContain("Sin coincidencias");
  });
});
