import { describe, expect, it } from "vitest";
import type { CertificadoRedactado } from "@/db/schema";
import { construirFicha, mismasVersiones } from "./ficha-maestra";
import { claveRevision, pendientesDelWord, revisarIdentidad } from "./revision";

const dato = { campo: "ID MGA", valor: "123", fuente: "MGA.pdf", ubicacion: "Página 2" } as const;
const soporte = { nombre: "MGA.pdf", versionId: "v1" };
const documento = (detalle: string) => ({
  nombre: "Afectación",
  contenido: { ficha: [{ dato: "Código MGA", detalle }] } as CertificadoRedactado,
});

describe("ficha maestra y revisión cruzada", () => {
  it("vincula la fuente exacta y detecta cambios de versión", () => {
    const { fichaMaestra } = construirFicha([dato], [soporte], [], 10);
    expect(fichaMaestra.datos).toEqual([{ ...dato, versionId: "v1" }]);
    expect(mismasVersiones(fichaMaestra, ["v2"])).toBe(false);
    expect(mismasVersiones(fichaMaestra, ["v1"])).toBe(true);
  });

  it("excluye datos sin respaldo, ambiguos o con valores en conflicto", () => {
    expect(construirFicha([dato], [], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([dato], [soporte, soporte], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([dato, { ...dato, valor: "321" }], [soporte], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([{ ...dato, fuente: "Indicaciones del equipo" }], [], ["Indicaciones del equipo"], null).fichaMaestra.datos).toHaveLength(1);
  });

  it("compara el ID con la ficha o entre documentos cuando falta la fuente", () => {
    const { fichaMaestra } = construirFicha([dato], [soporte], [], null);
    expect(revisarIdentidad(fichaMaestra, [documento("123"), documento("[código]")])).toEqual([]);
    expect(revisarIdentidad(fichaMaestra, [documento("321")])[0]).toMatch(/Afectación.*321.*123/);
    expect(revisarIdentidad({ ...fichaMaestra, datos: [] }, [documento("123"), documento("321")])).toHaveLength(2);
  });

  it("detecta campos del Word y del pie de revisión aunque Hugo no los declare", () => {
    expect(pendientesDelWord(documento("[código]").contenido, true)).toHaveLength(2);
    expect(pendientesDelWord(documento("123").contenido, false)).toEqual([]);
  });

  it("revisa solo versiones generadas, completas y activas", () => {
    const listo = { id: "1", estado: "listo", descartado: false, documento: { versionId: "v1" }, versionGeneradaId: "v1" };
    expect(claveRevision([listo, { ...listo, descartado: true, estado: "fallido" }])).toBe("v1");
    expect(claveRevision([{ ...listo, documento: { versionId: "v2" } }])).toBeNull();
    expect(claveRevision([{ ...listo, estado: "redactando" }])).toBeNull();
  });
});
