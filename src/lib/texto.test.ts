import { describe, expect, it } from "vitest";
import { decodificarTexto, sinRayas } from "./texto";

describe("decodificarTexto", () => {
  it("decodifica UTF-8 estándar con tildes y eñes", () => {
    const bytes = new TextEncoder().encode("Dotación pedagógica, año 2026");
    expect(decodificarTexto(bytes)).toBe("Dotación pedagógica, año 2026");
  });

  it("usa Windows-1252 como respaldo cuando el archivo no es UTF-8 válido", () => {
    // "Año 2026: dotación €" en Windows-1252 (0xF1 = ñ, 0xF3 = ó, 0x80 = €)
    const bytes = new Uint8Array([
      0x41, 0xf1, 0x6f, 0x20, 0x32, 0x30, 0x32, 0x36, 0x3a, 0x20, 0x64, 0x6f, 0x74, 0x61, 0x63, 0x69, 0xf3, 0x6e, 0x20,
      0x80,
    ]);
    expect(decodificarTexto(bytes)).toBe("Año 2026: dotación €");
  });
});

describe("sinRayas", () => {
  it("convierte incisos entre rayas en paréntesis y códigos en dos puntos", () => {
    expect(
      sinRayas("terminales funcionales y actualizados —10.627 equipos existentes con obsolescencia—; y (iii)"),
    ).toBe("terminales funcionales y actualizados (10.627 equipos existentes con obsolescencia); y (iii)");
    expect(sinRayas("2201050 — Servicio de accesibilidad a contenidos web")).toBe(
      "2201050: Servicio de accesibilidad a contenidos web",
    );
    expect(sinRayas("**2201069** — Infraestructura educativa dotada")).toBe(
      "**2201069**: Infraestructura educativa dotada",
    );
  });

  it("conserva rangos numéricos con guion, celdas vacías y comas sin duplicar puntuación", () => {
    expect(sinRayas("—")).toBe("-");
    expect(sinRayas("Perfiles de 20–40 Mbps (2025 — 2026)")).toBe("Perfiles de 20-40 Mbps (2025-2026)");
    expect(sinRayas("El proyecto —según el Anexo 1 (OXI-R)—.")).toBe("El proyecto, según el Anexo 1 (OXI-R).");
    expect(sinRayas("DEPARTAMENTO DE RISARALDA — DESPACHO")).toBe("DEPARTAMENTO DE RISARALDA, DESPACHO");
  });
});
