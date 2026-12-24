import { afterEach, describe, expect, it, vi } from "vitest";
import { guardarBorrador, leerBorrador, type Borrador } from "./borrador";
import { DATOS_VACIOS } from "./formulario";

const almacen = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => almacen.get(k) ?? null,
  setItem: (k: string, v: string) => almacen.set(k, v),
  removeItem: (k: string) => almacen.delete(k),
});
afterEach(() => almacen.clear());

const borrador = (datos: object): Borrador => ({
  modo: "expediente",
  datos: { ...DATOS_VACIOS, nombre: "Dotación", departamento: "Risaralda", ...datos },
  mensajes: [],
  marcas: {},
  archivos: [],
  otraEntidad: false,
});

describe("borrador", () => {
  it("conserva los otros departamentos", () => {
    const otrosTerritorios = [{ departamento: "Caldas", municipios: ["Palestina"], entidad: null }];
    guardarBorrador("b", borrador({ otrosTerritorios }));
    expect(leerBorrador("b")?.datos.otrosTerritorios).toEqual(otrosTerritorios);
  });

  it("abre los borradores guardados antes de admitir varios departamentos", () => {
    guardarBorrador("b", borrador({ otrosTerritorios: undefined }));
    expect(leerBorrador("b")?.datos).toMatchObject({ departamento: "Risaralda", otrosTerritorios: [] });
  });
});
