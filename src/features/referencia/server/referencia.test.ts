import { describe, expect, it, vi } from "vitest";
import { INDICE_PRUEBA, textoPrueba } from "@test/fixtures/indice-referencia";
import { lineaInversion } from "@/db/schema";
import { ANEXO_1, ANEXO_1_OXI_R, seccionDeLinea } from "../domain/anexo-1";

vi.mock("./indice", () => ({
  leerTextos: async (rutas: string[]) => new Map(rutas.map((r) => [r, textoPrueba(r)])),
}));

const { partesDeReferencia, seleccionarReferencia } = await import("./referencia");
type DocumentoReferencia = import("./referencia").DocumentoReferencia;

const INDICE = INDICE_PRUEBA;
const SIN_TOPE = Number.MAX_SAFE_INTEGER;
const ids = (s: ReturnType<typeof seleccionarReferencia>) => s.piezas.map((p) => p.id);

describe("biblioteca de referencia", () => {
  it("cada línea de inversión tiene su sección en el Anexo 1", () => {
    const secciones = INDICE.documentos.find((d) => d.id === ANEXO_1)?.secciones ?? [];
    for (const linea of lineaInversion.enumValues) expect(seccionDeLinea(secciones, linea), linea).toBeDefined();
  });

  it("no hay dos documentos con la misma huella", () => {
    const huellas = INDICE.documentos.map((d) => d.sha256);
    expect(new Set(huellas).size).toBe(huellas.length);
  });
});

describe("el Anexo 1 de cada modalidad", () => {
  const anexo = INDICE.documentos.find((d) => d.id === ANEXO_1)!;
  const seccion = (id: string, titulo: string) => ({ id, titulo, paginas: [1, 2] as [number, number], tokens: 100, ruta: `app/x/${id}` });
  const ordinario: DocumentoReferencia = { ...anexo, modalidades: ["oxi_tradicional"] };
  const oxiR: DocumentoReferencia = {
    ...anexo,
    id: ANEXO_1_OXI_R,
    sha256: "oxi-r",
    modalidades: ["oxi_reconstruccion"],
    secciones: [
      seccion("00-portada-y-contenido", "Portada y tabla de contenido"),
      seccion("06-gestion-de-riesgo-de-desastres", "6. LÍNEA DE INVERSIÓN DE GESTIÓN DE RIESGO DE DESASTRES"),
      seccion("09-infraestructura-deportiva", "9. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA DEPORTIVA"),
    ],
  };
  const indice = { documentos: [...INDICE.documentos.filter((d) => d.id !== ANEXO_1), ordinario, oxiR] };
  const elegir = (modalidad: "oxi_reconstruccion" | "oxi_tradicional" | null, linea: "deporte" | "cambio_climatico" | "cultura") =>
    seleccionarReferencia(indice, { uso: "evaluador", modalidad, opcion: null, fase: null, linea, maxTokens: SIN_TOPE });

  it("a OXI-R le da la sección de su propio anexo, buscada por tema y no por número", () => {
    expect(ids(elegir("oxi_reconstruccion", "deporte"))).toContain(`${ANEXO_1_OXI_R}/09-infraestructura-deportiva`);
    expect(ids(elegir("oxi_reconstruccion", "cambio_climatico"))).toContain(`${ANEXO_1_OXI_R}/06-gestion-de-riesgo-de-desastres`);
    expect(ids(elegir("oxi_tradicional", "deporte"))).toContain(`${ANEXO_1}/10-infraestructura-deportiva`);
  });

  it("si el anexo de la modalidad no trae la línea, lo dice en vez de mandar la de otra modalidad", () => {
    const s = elegir("oxi_reconstruccion", "cultura");
    expect(ids(s).some((id) => id.includes("/"))).toBe(false);
    expect(s.seccionSectorial).toBe("sin_seccion");
  });

  it("sin modalidad manda una sola sección sectorial", () => {
    expect(ids(elegir(null, "deporte")).filter((id) => id.includes("/"))).toHaveLength(1);
  });
});

describe("seleccionarReferencia", () => {
  it("al evaluador de OXI-R le da la normativa de la modalidad y solo la sección de su línea", () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens: SIN_TOPE });
    expect(ids(s)).toEqual(
      expect.arrayContaining(["manual-operativo-oxi-r", "decreto-1389-2026", `${ANEXO_1}/04-educacion-publica`, "anexo-6-oxi-r-lista-habilitantes-factibilidad"]),
    );
    // Las listas, cartas y modelos de costos del régimen ordinario no.
    expect(ids(s)).not.toContain("anexo-10-lista-habilitantes-factibilidad");
    expect(ids(s)).not.toContain("anexo-13-estructura-costos-fiducia");
    expect(ids(s).filter((id) => id.startsWith(`${ANEXO_1}/`))).toHaveLength(1);
    // Solo del formulador o del chat.
    expect(ids(s)).not.toContain("ejemplo-documento-tecnico");
    expect(ids(s)).not.toContain("plantilla-cronograma");
    expect(ids(s)).not.toContain("guia-vinculacion-plataforma");
    expect(s.seccionSectorial).toBe("incluida");
    expect(s.omitidas).toEqual([]);
  });

  it("la modalidad ordinaria no recibe el Manual OXI-R ni el Decreto 1389", () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_tradicional", opcion: "fiducia", fase: "factibilidad", linea: "transporte", maxTokens: SIN_TOPE });
    expect(ids(s)).not.toContain("manual-operativo-oxi-r");
    expect(ids(s)).not.toContain("decreto-1389-2026");
    expect(ids(s)).toContain(`${ANEXO_1}/08-infraestructura-de-transporte`);
    expect(ids(s)).toContain("manual-operativo-oxi");
  });

  it("OXI-R no recibe el Manual Operativo ordinario, y el instructivo de la PIIP es solo del chat", () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens: SIN_TOPE });
    expect(ids(s)).not.toContain("manual-operativo-oxi");
    expect(ids(s)).not.toContain("anexo-5-instructivo-piip");
  });

  it("manda solo el modelo de costos de la opción", () => {
    const costos = (opcion: "fiducia" | "convenio") =>
      ids(seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_tradicional", opcion, fase: "factibilidad", linea: "educacion", maxTokens: SIN_TOPE })).filter(
        (id) => id.includes("estructura-costos"),
      );
    expect(costos("fiducia")).toEqual(["anexo-13-estructura-costos-fiducia"]);
    expect(costos("convenio")).toEqual(["anexo-23-estructura-costos-convenio"]);
  });

  it("en OXI-R manda la lista de su Manual de la fase, para Fiducia y Convenio", () => {
    for (const opcion of ["fiducia", "convenio"] as const) {
      const listas = (fase: "prefactibilidad" | "factibilidad") =>
        ids(seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion, fase, linea: "educacion", maxTokens: SIN_TOPE })).filter(
          (id) => id.includes("lista-habilitantes"),
        );
      expect(listas("prefactibilidad")).toEqual(["anexo-5-oxi-r-lista-habilitantes-prefactibilidad"]);
      expect(listas("factibilidad")).toEqual(["anexo-6-oxi-r-lista-habilitantes-factibilidad"]);
    }
  });

  it("manda solo la lista de verificación de la opción y la fase", () => {
    const LISTAS = [
      "anexo-10-lista-habilitantes-factibilidad",
      "anexo-21-lista-habilitantes-factibilidad-convenio",
      "anexo-7-lista-habilitantes-prefactibilidad",
      "anexo-20-lista-habilitantes-prefactibilidad-convenio",
    ];
    const listas = (opcion: "fiducia" | "convenio", fase: "prefactibilidad" | "factibilidad") =>
      ids(seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_tradicional", opcion, fase, linea: "educacion", maxTokens: SIN_TOPE })).filter(
        (id) => LISTAS.includes(id),
      );
    expect(listas("fiducia", "factibilidad")).toEqual(["anexo-10-lista-habilitantes-factibilidad"]);
    expect(listas("convenio", "factibilidad")).toEqual(["anexo-21-lista-habilitantes-factibilidad-convenio"]);
    expect(listas("fiducia", "prefactibilidad")).toEqual(["anexo-7-lista-habilitantes-prefactibilidad"]);
    expect(listas("convenio", "prefactibilidad")).toEqual(["anexo-20-lista-habilitantes-prefactibilidad-convenio"]);
  });

  it("sin línea de inversión no manda ninguna sección del Anexo 1", () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: null, maxTokens: SIN_TOPE });
    expect(ids(s).some((id) => id.startsWith(ANEXO_1))).toBe(false);
    expect(s.seccionSectorial).toBe("sin_linea");
  });

  it("si no cabe todo, omite lo más largo y respeta el tope", () => {
    const completa = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens: SIN_TOPE });
    const maxTokens = completa.tokens - 1;
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens });
    expect(s.tokens).toBeLessThanOrEqual(maxTokens);
    // La sección de educación (66K) es la más larga.
    expect(s.omitidas).toEqual([expect.stringContaining("EDUCACIÓN PÚBLICA")]);
    expect(s.seccionSectorial).toBe("no_cupo");
    expect(ids(s)).toContain("anexo-6-oxi-r-lista-habilitantes-factibilidad");
  });

  it("ordena normativa, listas y plantillas", () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "salud", maxTokens: SIN_TOPE });
    const tipos = s.piezas.map((p) => p.tipo);
    expect(tipos).toEqual([...tipos].sort((a, b) => ["normativa", "lista", "plantilla"].indexOf(a) - ["normativa", "lista", "plantilla"].indexOf(b)));
  });
});

describe("partesDeReferencia", () => {
  it("encabeza cada texto con título, versión y páginas, y avisa lo que no cupo", async () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "deporte", maxTokens: 40_000 });
    const texto = (await partesDeReferencia(s)).map((p) => p.text).join("\n");
    expect(texto).toContain("NO son parte del expediente");
    expect(texto).toContain("--- Referencia: Anexo 1. Requisitos generales y específicos para la viabilidad de proyectos. 10. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA DEPORTIVA (normativa, versión ago. 2026, páginas 172 a 175) ---");
    expect(texto).toContain("No cupieron en esta llamada");
    expect(texto).toContain("Manual Operativo");
  });

  it("al ideador sin modalidad elegida le da la normativa de las dos, sin inclinarlo por una", () => {
    const s = seleccionarReferencia(INDICE, { uso: "ideador", modalidad: null, opcion: null, fase: null, linea: null, maxTokens: 150_000 });
    expect(ids(s)).toEqual(expect.arrayContaining(["manual-operativo-oxi", "manual-operativo-oxi-r"]));
  });

  it("sin línea de inversión avisa que no van los requisitos sectoriales", async () => {
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_tradicional", opcion: "fiducia", fase: "factibilidad", linea: null, maxTokens: SIN_TOPE });
    const texto = (await partesDeReferencia(s)).map((p) => p.text).join("\n");
    expect(texto).toContain("no tiene línea de inversión registrada");
  });

  it("si la sección sectorial no cupo, pide no juzgar los requisitos sectoriales", async () => {
    const completa = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens: SIN_TOPE });
    const s = seleccionarReferencia(INDICE, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad", linea: "educacion", maxTokens: completa.tokens - 1 });
    const texto = (await partesDeReferencia(s)).map((p) => p.text).join("\n");
    expect(texto).toContain("no cupo en esta llamada");
    expect(texto).not.toContain("no tiene línea de inversión registrada");
  });

  it("un documento que la ART retiró sigue llegando, con el aviso de que puede no estar vigente", async () => {
    const sincronizacion = { fuente: "art-oxi-tradicional", origenUrl: null, sincronizadoEn: null, verificadoEn: null, retirado: true };
    const indice = {
      documentos: INDICE.documentos.map((d) => (d.id === "manual-operativo-oxi" ? { ...d, sincronizacion } : d)),
    };
    const opciones = { uso: "evaluador", modalidad: "oxi_tradicional", opcion: "fiducia", fase: "factibilidad", linea: null, maxTokens: SIN_TOPE } as const;
    const s = seleccionarReferencia(indice, opciones);
    expect(s.piezas.find((p) => p.id === "manual-operativo-oxi")?.retirado).toBe(true);
    const partes = (await partesDeReferencia(s)).map((p) => p.text);
    const manual = partes.find((t) => t.startsWith("--- Referencia: Manual Operativo") && t.includes("ya no publica"));
    expect(manual).toBeDefined();
    expect(partes.filter((t) => t.includes("ya no publica"))).toHaveLength(1);
    expect(seleccionarReferencia(INDICE, opciones).piezas.every((p) => !p.retirado)).toBe(true);
  });
});
