import { afterEach, describe, expect, it, vi } from "vitest";
import { guardarBorrador, leerBorrador, type Borrador } from "./components/asistente/borrador";
import { DATOS_VACIOS } from "./components/asistente/formulario";
import type { ValorLectura } from "./lectura-expediente";
import { aplicarCambios, mensajeDeHugo } from "./entrevista";

describe("entrevista de proyecto", () => {
  it("presenta una pregunta por turno aunque el modelo mezcle temas", () => {
    expect(mensajeDeHugo({ texto: "Revisé la ficha. ¿En qué etapa está? ¿Quién lo formuló?", opciones: ["Propio"] }))
      .toEqual({ autor: "hugo", texto: "Revisé la ficha. ¿En qué etapa está?", opciones: [] });
  });

  it("aplica la ubicación en orden, respeta los catálogos y distingue sugerencias", () => {
    const ficha: Record<string, ValorLectura> = {};
    const fuentes: Record<string, string> = {};
    aplicarCambios({ descripcion: "Falta agua potable. Se instalarán filtros.", cambios: [
      { campo: "municipios", valor: "Istmina, Medellín", sugerido: false },
      { campo: "nombre", valor: "Agua potable en Istmina", sugerido: true },
      { campo: "departamento", valor: "choco", sugerido: false },
      { campo: "fase", valor: "por definir", sugerido: true },
    ] }, () => String(ficha.departamento ?? ""), (campo, valor, fuente) => {
      ficha[campo] = valor;
      fuentes[campo] = fuente;
    });
    expect(ficha).toEqual({ descripcion: "Falta agua potable. Se instalarán filtros.", nombre: "Agua potable en Istmina", departamento: "Chocó", municipios: ["Istmina"] });
    expect(fuentes.nombre).toBe("Sugerencia de Hugo");
    expect(fuentes.municipios).toBe("Tu respuesta");
  });
});

describe("borrador local", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retoma fichas parciales por usuario, descarta datos corruptos y limpia al guardar", () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      setItem: almacen.set.bind(almacen), getItem: almacen.get.bind(almacen), removeItem: almacen.delete.bind(almacen),
    });
    const borrador: Borrador = {
      modo: "idea", datos: { ...DATOS_VACIOS, nombre: "Ag", estado: "ideacion" },
      archivos: [], otraEntidad: false, marcas: {}, mensajes: [{ autor: "usuario", texto: "Falta agua potable" }],
    };
    guardarBorrador("a", borrador);
    expect(leerBorrador("a")).toEqual(borrador);
    expect(leerBorrador("b")).toBeNull();
    guardarBorrador("a", null);
    expect(leerBorrador("a")).toBeNull();
    almacen.set("a", JSON.stringify({ ...borrador, datos: { ...borrador.datos, estado: "inválido" } }));
    expect(leerBorrador("a")).toBeNull();
  });
});
