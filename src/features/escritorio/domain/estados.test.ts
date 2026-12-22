import { describe, expect, it } from "vitest";
import { estadoCertificados, estadoControles, estadoDeCarpeta, estadoDocumento, estadoModelo, estadoObservaciones, type EstadoEscritorio } from "./estados";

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
