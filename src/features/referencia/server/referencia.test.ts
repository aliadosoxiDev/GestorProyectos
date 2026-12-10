import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lineaInversion } from "@/db/schema";
import {
  ANEXO_1,
  documentoDeReferencia,
  INDICE,
  partesDeReferencia,
  SECCION_ANEXO_1,
  seleccionarReferencia,
} from "./referencia";

const SIN_TOPE = Number.MAX_SAFE_INTEGER;
const ids = (s: ReturnType<typeof seleccionarReferencia>) => s.piezas.map((p) => p.id);

describe("biblioteca de referencia", () => {
  it("cada línea de inversión tiene su sección en el Anexo 1", () => {
    const secciones = INDICE.documentos.find((d) => d.id === ANEXO_1)?.secciones?.map((s) => s.id) ?? [];
    for (const linea of lineaInversion.enumValues) expect(secciones).toContain(SECCION_ANEXO_1[linea]);
  });

  it("reconoce un documento solo por su huella exacta", () => {
    const anexo = INDICE.documentos.find((d) => d.id === ANEXO_1)!;
    expect(documentoDeReferencia(anexo.sha256)?.id).toBe(ANEXO_1);
    expect(documentoDeReferencia("0".repeat(64))).toBeNull();
    expect(documentoDeReferencia(null)).toBeNull();
  });

  it("no hay dos documentos con la misma huella", () => {
    const huellas = INDICE.documentos.map((d) => d.sha256);
    expect(new Set(huellas).size).toBe(huellas.length);
  });

  it("cada texto del índice está en disco", () => {
    const rutas = INDICE.documentos.flatMap((d) => [d.ruta, ...(d.secciones ?? []).map((s) => s.ruta)]).filter(Boolean);
    for (const ruta of rutas) expect(existsSync(path.join(process.cwd(), "contenido/referencia", ruta!))).toBe(true);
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
});
