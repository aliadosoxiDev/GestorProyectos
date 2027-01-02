import { describe, expect, it } from "vitest";
import { INDICE_PRUEBA, textoPrueba } from "@test/fixtures/indice-referencia";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { ANEXO_1 } from "../domain/anexo-1";
import { buscarEnBiblioteca } from "./buscar-en-biblioteca";
import { piezasConsultables } from "./consulta-referencia";

const pieza = (id: string) => ({ id, titulo: id, version: null });
const buscar = (textos: { pieza: ReturnType<typeof pieza>; texto: string }[], consulta: string) =>
  buscarEnBiblioteca(textos, consulta);

describe("buscarEnBiblioteca", () => {
  it("encuentra sin tildes, da la página, el `desde` para leer y la huella", () => {
    const texto = ["[Página 10]", "otra cosa", "[Página 11]", "Certificado de uso del suelo expedido", "por planeación."].join("\n");
    const { resultados: [r] } = buscar([{ pieza: pieza("a"), texto }], "certificado uso del suelo");
    expect(r.documento).toBe("a");
    expect(r.pagina).toBe(11);
    expect(r.fragmento).toContain("Certificado de uso del suelo");
    expect(texto.slice(r.desde)).toContain("Certificado");
    expect(r.huella).toBe(huellaTexto(texto));
  });

  it("encuentra términos afines aunque no estén las palabras pedidas", () => {
    const textos = [
      { pieza: pieza("dotacion"), texto: "La dotación de mobiliario institucional incluye escritorios." },
      { pieza: pieza("vias"), texto: "La estructura del pavimento se diseña con el tránsito esperado." },
    ];
    const { resultados } = buscar(textos, "pupitres para colegios");
    expect(resultados[0].documento).toBe("dotacion");
  });

  it("prefiere la palabra poco común a la que aparece en todos los fragmentos", () => {
    const textos = [
      { pieza: pieza("a"), texto: "El proyecto debe cumplir el proyecto del proyecto." },
      { pieza: pieza("b"), texto: "El proyecto reconoce imprevistos hasta un máximo." },
      { pieza: pieza("c"), texto: "Proyecto con cronograma." },
    ];
    const { resultados } = buscar(textos, "imprevistos del proyecto");
    expect(resultados[0].documento).toBe("b");
  });

  it("encuentra los requisitos sectoriales reales en la biblioteca", () => {
    const piezas = piezasConsultables(INDICE_PRUEBA, "chat", "oxi_reconstruccion");
    const textos = piezas.map((p) => ({ pieza: p, texto: textoPrueba(p.ruta) }));
    const { resultados } = buscarEnBiblioteca(textos, "infraestructura educativa");
    expect(resultados.some((x) => x.documento === `${ANEXO_1}/04-educacion-publica`)).toBe(true);
  });

  it("sin coincidencias avisa en vez de devolver resultados", () => {
    const r = buscar([{ pieza: pieza("a"), texto: "Cronograma de obra." }], "fiducia");
    expect(r.encontrados).toBe(0);
    expect(r.aviso).toContain("Sin coincidencias");
  });
});
