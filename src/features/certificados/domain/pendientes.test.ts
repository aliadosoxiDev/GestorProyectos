import { expect, it } from "vitest";
import { conClase, gruposDePuntos, pendientesDelProyecto, pendientesDelDocumento, porResolver } from "./pendientes";

it("pone primero lo que impide firmar, sin repetidos ni lo que es de todo el proyecto", () => {
  const lista = pendientesDelDocumento([
    { texto: "Nombre del alcalde", clase: "entidad" },
    { texto: "Presupuesto sin conciliar", clase: "proyecto" },
    { texto: "Fiducia o Convenio\u003b lo define el contribuyente", clase: "equipo" },
    { texto: "Tres sedes con otra obra", clase: "contradiccion" },
    { texto: "nombre del alcalde.", clase: "contradiccion" },
  ]);
  expect(lista).toEqual([
    { texto: "Tres sedes con otra obra", clase: "firma" },
    { texto: "Fiducia o Convenio, lo define el contribuyente", clase: "equipo" },
    { texto: "Nombre del alcalde", clase: "entidad" },
  ]);
  expect(porResolver(lista)).toBe(2);
});

it("no repite en un documento un tema que ya está anotado para todo el proyecto", () => {
  const lista = [{ texto: "Definir Fiducia o Convenio", clase: "equipo" as const }, { texto: "Falta la tabla de sedes", clase: "equipo" as const }];
  expect(pendientesDelDocumento(lista, ["Definir el contribuyente. No está en la ficha."]).map((p) => p.texto)).toEqual(["Falta la tabla de sedes"]);
  expect(pendientesDelDocumento(lista)).toHaveLength(2);
});

it("deja una lista corta de pendientes del proyecto, cada uno con su acción primero", () => {
  const muchos = Array.from({ length: 12 }, (_, i) => ({ accion: `Definir ${i}.`, motivo: "Hay dos cifras" }));
  expect(pendientesDelProyecto(muchos)).toHaveLength(8);
  expect(pendientesDelProyecto([{ accion: "Obtener el certificado de sostenibilidad.", motivo: "Lo pide el Anexo 1" }])).toEqual([]);
  expect(pendientesDelProyecto(muchos)[0]).toBe("Definir 0. Hay dos cifras");
});

it("los documentos de antes, con solo el texto, quedan por revisar y sin clasificar", () => {
  const lista = conClase(["Falta el acuerdo", { texto: "Definir la fiducia", clase: "equipo" }, { texto: "Firma", clase: "entidad" }, { texto: "Cifras distintas", clase: "firma" }]);
  expect(lista[0]).toEqual({ texto: "Falta el acuerdo", clase: "equipo", sinClasificar: true });
  expect(porResolver(lista)).toBe(3);
  expect(gruposDePuntos(lista).map((g) => [g.grupo, g.puntos.map((p) => p.texto)])).toEqual([
    ["firma", ["Cifras distintas"]],
    ["sinClasificar", ["Falta el acuerdo"]],
    ["equipo", ["Definir la fiducia"]],
    ["entidad", ["Firma"]],
  ]);
  expect(gruposDePuntos([])).toEqual([]);
});
