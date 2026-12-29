import { describe, expect, it } from "vitest";
import { estadoAlcance, estadoArboles, estadoCertificados, estadoControles, estadoDeCarpeta, estadoDocumento, estadoModelo, estadoObservaciones, type EstadoEscritorio } from "./estados";

const pieza = (estado: EstadoEscritorio["estado"], detalle: string = estado): EstadoEscritorio => ({ estado, detalle });

describe("estado de una carpeta", () => {
  it("pone primero lo que hay que atender y luego lo que está en curso", () => {
    expect(estadoDeCarpeta([pieza("hecho"), pieza("actual"), pieza("alerta")]).estado).toBe("alerta");
    expect(estadoDeCarpeta([pieza("pendiente"), pieza("actual")]).estado).toBe("actual");
  });

  it("si nada pide atención, dice lo de su pieza principal", () => {
    expect(estadoDeCarpeta([pieza("hecho", "Aprobada"), pieza("pendiente", "Sin decidir")]).detalle).toBe("Aprobada");
    expect(estadoDeCarpeta([pieza("hecho", "Al día"), pieza("hecho", "Otra")]).detalle).toBe("Al día");
  });
});

it("el alcance pone primero lo que falta confirmar", () => {
  expect(estadoAlcance({ pendientes: 1, activos: 175, atrasados: 2 })).toEqual({ estado: "alerta", detalle: "1 cambio por confirmar" });
  expect(estadoAlcance({ pendientes: 0, activos: 175, atrasados: 0 })).toEqual({ estado: "hecho", detalle: "175 sedes o activos" });
  expect(estadoAlcance({ pendientes: 0, activos: 0, atrasados: 0 }).estado).toBe("pendiente");
});

describe("los árboles en la carpeta MGA", () => {
  const base = { enIdeacion: true, armado: true, hayFuentes: true, desactualizado: false, incompletos: false };
  const enIdeacion = [pieza("pendiente", "Se revisa en Estructuración"), pieza("pendiente")];
  const carpeta = (modulos: EstadoEscritorio[], arboles: EstadoEscritorio) => estadoDeCarpeta([...modulos, arboles], arboles);

  it("en Ideación la carpeta deja de verse vacía cuando el modelo está armado", () => {
    expect(carpeta(enIdeacion, estadoArboles(base))).toEqual({ estado: "hecho", detalle: "Árboles listos para ver" });
    expect(carpeta(enIdeacion, estadoArboles({ ...base, incompletos: true })).estado).toBe("actual");
    expect(carpeta(enIdeacion, estadoArboles({ ...base, armado: false, hayFuentes: false }))).toEqual({ estado: "pendiente", detalle: "Se arma al aprobar la idea" });
  });

  it("después mandan las alertas y los pendientes de los módulos", () => {
    const incompletos = estadoArboles({ ...base, enIdeacion: false, incompletos: true });
    const atrasados = estadoArboles({ ...base, enIdeacion: false, desactualizado: true });
    expect(carpeta([pieza("actual", "4 datos por respaldar")], incompletos).detalle).toBe("4 datos por respaldar");
    expect(carpeta([pieza("hecho"), pieza("alerta", "1 observación grave")], atrasados).detalle).toBe("1 observación grave");
    expect(carpeta([pieza("hecho")], estadoArboles({ ...base, enIdeacion: false })).detalle).toBe("Al día");
  });
});

describe("estados de las piezas", () => {
  const modelo = { enIdeacion: false, armado: true, hayFuentes: true, desactualizado: false, observacionesAltas: 0, pendientes: 0 };

  it("el modelo avisa primero lo grave", () => {
    expect(estadoModelo(modelo).estado).toBe("hecho");
    expect(estadoModelo({ ...modelo, observacionesAltas: 1, pendientes: 4 }).detalle).toBe("1 observación grave");
    expect(estadoModelo({ ...modelo, pendientes: 4 }).detalle).toBe("4 datos por respaldar");
    expect(estadoModelo({ ...modelo, enIdeacion: true, observacionesAltas: 6 }).estado).toBe("pendiente");
    expect(estadoModelo({ ...modelo, armado: false, hayFuentes: false }).estado).toBe("pendiente");
  });

  it("los certificados cuentan los redactados", () => {
    const base = { sinPaquete: false, enProceso: false, desactualizado: false };
    expect(estadoCertificados({ ...base, vigentes: [{ estado: "listo" }, { estado: "pendiente" }] }).detalle).toBe("1 de 2 redactados");
    expect(estadoCertificados({ ...base, vigentes: [{ estado: "listo" }, { estado: "fallido" }] }).estado).toBe("alerta");
    expect(estadoCertificados({ ...base, vigentes: [] }).estado).toBe("pendiente");
  });

  it("un documento en proceso que no avanza queda en alerta", () => {
    const ahora = new Date("2026-12-22T12:00:00Z");
    expect(estadoDocumento({ estado: "redactando", updatedAt: ahora }, ahora).estado).toBe("actual");
    expect(estadoDocumento({ estado: "redactando", updatedAt: new Date("2026-12-22T09:00:00Z") }, ahora).estado).toBe("alerta");
    expect(estadoDocumento({ estado: "aprobada", updatedAt: ahora }, ahora).estado).toBe("hecho");
  });

  it("los controles y las observaciones dicen cuánto falta", () => {
    expect(estadoControles("en_formulacion", 2).detalle).toBe("Faltan 2 controles");
    expect(estadoControles("listo", 0).estado).toBe("hecho");
    expect(estadoObservaciones([{ respondidaEn: null }, { respondidaEn: new Date() }]).detalle).toBe("1 sin responder");
  });
});
