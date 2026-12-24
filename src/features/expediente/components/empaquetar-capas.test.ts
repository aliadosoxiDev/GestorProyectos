import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { MIME_CAPA } from "@/lib/capas-mapa";
import { validarArchivo } from "./subir-al-expediente";
import { empaquetarCapas, recordarRuta } from "./empaquetar-capas";

vi.mock("../actions", () => ({ prepararSubida: vi.fn(), registrarDocumento: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

const archivo = (nombre: string, contenido = nombre) => new File([contenido], nombre);
const bytes = async (a: File) => Buffer.from(await a.arrayBuffer()).toString("hex");

describe("empaquetarCapas", () => {
  it("junta cada capa en un .zip que el expediente admite", async () => {
    const { archivos, fallos, avisos } = await empaquetarCapas(["plano.pdf", "Area.shp", "Area.dbf", "Area.prj", "Area.cpg"].map((n) => archivo(n)));
    expect(archivos.map((a) => a.name)).toEqual(["plano.pdf", "Area.zip"]);
    expect(archivos[1]!.type).toBe(MIME_CAPA);
    expect([...fallos, ...avisos]).toEqual([]);
    const zip = await JSZip.loadAsync(await archivos[1]!.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(["Area.cpg", "Area.dbf", "Area.prj", "Area.shp"]);
    expect(validarArchivo("3f2b1c9e-8d4a-4b6f-9c1e-2a7d5e8f0b13", archivos[1]!).success).toBe(true);
  });

  it("da el mismo .zip aunque los archivos lleguen en otro orden", async () => {
    const uno = await empaquetarCapas([archivo("Area.shp"), archivo("Area.prj")]);
    const otro = await empaquetarCapas([archivo("Area.prj"), archivo("Area.shp")]);
    expect(await bytes(uno.archivos[0]!)).toBe(await bytes(otro.archivos[0]!));
  });

  it("rechaza la capa sin .shp y avisa si falta el .prj o el .dbf", async () => {
    const { archivos, fallos, avisos } = await empaquetarCapas([archivo("Vias.dbf"), archivo("Vias.prj"), archivo("Area.shp")]);
    expect(archivos.map((a) => a.name)).toEqual(["Area.zip"]);
    expect(fallos).toHaveLength(1);
    expect(fallos[0]).toContain("falta el archivo .shp");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain(".prj y .dbf");
  });

  it("no mezcla capas de carpetas soltadas distintas", async () => {
    const { archivos } = await empaquetarCapas([recordarRuta(archivo("Area.shp", "1"), "/a/Area.shp"), recordarRuta(archivo("Area.shp", "2"), "/b/Area.shp")]);
    expect(archivos).toHaveLength(2);
  });
});
