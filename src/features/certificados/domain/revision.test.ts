import { describe, expect, it } from "vitest";
import type { CertificadoRedactado } from "@/db/schema";
import { camposFaltantes, completarFicha, conIdDelProyecto, construirFicha, vigenciaFicha } from "./ficha-maestra";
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
    expect(vigenciaFicha(fichaMaestra, ["v2"], null)).toEqual({ desactualizado: true, cambios: 1 });
    expect(vigenciaFicha(fichaMaestra, ["v1"], null)).toEqual({ desactualizado: false, cambios: 0 });
    expect(vigenciaFicha(fichaMaestra, ["v1"], "anexo")).toMatchObject({ desactualizado: true });
  });

  it("solo invalida la ficha si cambia una de sus fuentes o un libro del anexo", () => {
    const sedes = { nombre: "Sedes.xlsx", versionId: "s1" };
    const otro = { nombre: "Acta.pdf", versionId: "a1" };
    const { fichaMaestra } = construirFicha([dato], [soporte, sedes, otro], [], 10, ["Sedes.xlsx"]);
    expect(fichaMaestra.fuentes).toEqual(["s1", "v1"]);
    expect(vigenciaFicha(fichaMaestra, ["v1", "s1", "a2", "n1"], null)).toEqual({ desactualizado: false, cambios: 2 });
    expect(vigenciaFicha(fichaMaestra, ["v1", "s2", "a1"], null).desactualizado).toBe(true);
    // Un plan anterior a `fuentes` exige todas las versiones que había, pero no se bloquea por las nuevas.
    const anterior = { ...fichaMaestra, fuentes: undefined };
    expect(vigenciaFicha(anterior, ["v1", "s1", "a1", "n1"], null).desactualizado).toBe(false);
    expect(vigenciaFicha(anterior, ["v1", "s1"], null).desactualizado).toBe(true);
  });

  it("excluye datos sin respaldo, ambiguos o con valores en conflicto", () => {
    expect(construirFicha([dato], [], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([{ ...dato, valor: "[ID MGA, por confirmar]" }], [soporte], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([dato], [soporte, soporte], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([dato, { ...dato, valor: "321" }], [soporte], [], null).fichaMaestra.datos).toEqual([]);
    expect(construirFicha([{ ...dato, fuente: "Indicaciones del equipo" }], [], ["Indicaciones del equipo"], null).fichaMaestra.datos).toHaveLength(1);
  });

  it("la segunda entrega llena lo que faltó sin tocar lo ya sustentado", () => {
    const entidad = { ...dato, campo: "Entidad", valor: "Risaralda" } as const;
    const faltan = camposFaltantes(construirFicha([dato], [soporte], [], null).fichaMaestra.datos);
    expect(faltan).toHaveLength(8);
    expect(faltan).not.toContain("ID MGA");
    expect(completarFicha([dato], [{ ...dato, valor: "999" }, entidad], faltan)).toEqual([dato, entidad]);
    expect(completarFicha([{ ...entidad, fuente: "Otra.pdf" }], [entidad], ["Entidad"])).toEqual([entidad]);
    expect(completarFicha([dato], [], faltan)).toEqual([dato]);
  });

  it("varios decretos caben en la ficha y dos presupuestos siguen siendo un conflicto", () => {
    const varios = (campo: "Decretos" | "Presupuesto") => construirFicha([{ ...dato, campo }, { ...dato, campo, valor: "321" }], [soporte], [], null).fichaMaestra.datos;
    expect(varios("Decretos")).toHaveLength(2);
    expect(varios("Presupuesto")).toEqual([]);
  });

  it("deja el ID MGA en cifras y acepta la primera fuente válida de varias", () => {
    const con = (cambios: object) => construirFicha([{ ...dato, ...cambios }], [soporte], [], null).fichaMaestra.datos[0];
    expect(con({ valor: "1897046 (código BPIN 1897046)" }).valor).toBe("1897046");
    expect(con({ valor: "1897046 o 2024123" }).valor).toBe("1897046 o 2024123");
    expect(con({ fuente: "Otra.pdf; MGA.pdf" })).toMatchObject({ fuente: "MGA.pdf", versionId: "v1" });
  });

  it("compara el ID con la ficha o entre documentos cuando falta la fuente", () => {
    const { fichaMaestra } = construirFicha([dato], [soporte], [], null);
    expect(revisarIdentidad(fichaMaestra, [documento("123"), documento("[código]")])).toEqual([]);
    expect(revisarIdentidad(fichaMaestra, [documento("321")])[0]).toMatch(/Afectación.*321.*123/);
    expect(revisarIdentidad({ ...fichaMaestra, datos: [] }, [documento("123"), documento("321")])).toHaveLength(2);
  });

  it("detecta campos del Word y del pie de revisión aunque Hugo no los declare", () => {
    expect(pendientesDelWord(documento("[código]").contenido, true)).toEqual([{ texto: "En el Word: completar el campo resaltado, poner quién proyectó, revisó y aprobó.", clase: "entidad" }]);
    expect(pendientesDelWord(documento("123").contenido, false)).toEqual([]);
  });

  it("revisa solo versiones generadas, completas y activas", () => {
    const listo = { id: "1", estado: "listo", descartado: false, documento: { versionId: "v1" }, versionGeneradaId: "v1" };
    expect(claveRevision([listo, { ...listo, descartado: true, estado: "fallido" }])).toBe("v1");
    expect(claveRevision([{ ...listo, documento: { versionId: "v2" } }])).toBeNull();
    expect(claveRevision([{ ...listo, estado: "redactando" }])).toBeNull();
  });
});

it("exige la identidad confirmada en las fichas sin imponerla a los documentos sin ficha", () => {
  const ficha = { datos: [{ ...dato, versionId: "v1" }], versiones: [], filasAnexo: 1, seleccion: { propuestas: [], aprobadas: [] } };
  const docs = ["alcalde", "etnico", "cotizacion"].map(tipo => ({ ...documento("[ID]"), tipo }));
  expect(revisarIdentidad(ficha, docs)).toHaveLength(2);
  // Si el equipo confirmó sin ID MGA, no se le reprocha a cada documento.
  expect(revisarIdentidad({ ...ficha, datos: [] }, docs).filter(a => a.includes("ID MGA"))).toEqual([]);
});

it("reconoce las dos etiquetas MGA de los certificados departamentales y municipales", () => {
  const { fichaMaestra } = construirFicha([dato, { ...dato, campo: "Nombre del proyecto", valor: "Dotación" }], [soporte], [], null);
  const doc = documento("999");
  doc.contenido.ficha[0].dato = "Código ID MGA";
  doc.contenido.ficha.push({ dato: "Nombre del proyecto (MGA)", detalle: "Otro proyecto" });
  expect(revisarIdentidad(fichaMaestra, [doc])).toHaveLength(2);
});

it("no confunde el nombre del proyecto por tildes, mayúsculas ni el punto final", () => {
  const { fichaMaestra } = construirFicha([{ ...dato, campo: "Nombre del proyecto", valor: "Dotación de Apía." }], [soporte], [], null);
  const doc = documento("x");
  doc.contenido.ficha[0] = { dato: "Nombre del proyecto", detalle: "dotacion de apia" };
  expect(revisarIdentidad(fichaMaestra, [doc])).toEqual([]);
});

it("reconoce la identificación MGA entre paréntesis", () => {
  const { fichaMaestra } = construirFicha([dato], [soporte], [], null);
  const doc = documento("123");
  doc.contenido.ficha[0].dato = "Identificación (ID MGA)";
  expect(revisarIdentidad({ ...fichaMaestra, seleccion: { propuestas: [], aprobadas: [] } }, [doc]).filter(a => a.includes("ID MGA"))).toEqual([]);
});

it("usa el código de la ficha del proyecto si Hugo no entregó el ID MGA con fuente", () => {
  const { fichaMaestra } = construirFicha([{ ...dato, fuente: "> OMITIDO" }], [soporte], [], null);
  expect(conIdDelProyecto(fichaMaestra, "1897046").datos).toMatchObject([{ campo: "ID MGA", valor: "1897046", fuente: "Ficha del proyecto" }]);
  expect(conIdDelProyecto(fichaMaestra, null).datos).toEqual([]);
  const conId = construirFicha([dato], [soporte], [], null).fichaMaestra;
  expect(conIdDelProyecto(conId, "1897046")).toBe(conId);
});
