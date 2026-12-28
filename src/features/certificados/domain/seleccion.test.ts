import { expect, it } from "vitest";
import type { FichaMaestra } from "@/db/schema";
import { controlEnvio } from "./control";
import { conDatoDelEquipo } from "./ficha-maestra";
import { seleccionarDocumentos } from "./seleccion";

const ficha: FichaMaestra = {
  datos: [], versiones: [], filasAnexo: 21, versionAnexo: "v",
  control: { municipios: ["Apía"], departamental: true, errores: [] },
  seleccion: { propuestas: [
    { tipo: "alcalde", ambito: "Apía", motivo: "21 sedes" },
    { tipo: "cotizacion", ambito: "Gerencia", motivo: "Presupuesto" },
  ] },
};
const entrada = {
  proyectoId: "p", version: "v", nombre: "Dotación", mga: "123", exclusiones: "",
  sectorial: ["Educación"], etnico: ["APIA"], cotizacion: ["Gerencia"],
};

it("exige confirmar las exclusiones y rechaza versiones o municipios ajenos", () => {
  expect(() => seleccionarDocumentos(ficha, { ...entrada, version: "otra" })).toThrow(/actualiza/);
  expect(() => seleccionarDocumentos(ficha, { ...entrada, etnico: ["Marsella"] })).toThrow(/municipio/);
  expect(() => seleccionarDocumentos(ficha, { ...entrada, cotizacion: ["Equipos"] })).toThrow(/exclusiones/);
  expect(() => seleccionarDocumentos(ficha, { ...entrada, etnico: ["Apía", "APIA"] })).toThrow(/repetido/);
  expect(seleccionarDocumentos(ficha, { ...entrada, etnico: [], exclusiones: "No hay sedes en el territorio." }).filas).toHaveLength(7);
});

it("no pide explicar un grupo en el que Hugo no propuso nada", () => {
  expect(seleccionarDocumentos(ficha, { ...entrada, sectorial: [], etnico: [] }).filas).toHaveLength(6);
  expect(() => seleccionarDocumentos(ficha, { ...entrada, cotizacion: [] })).toThrow(/exclusiones/);
});

it("confirma sin ID MGA y lo deja una sola vez como punto por resolver", () => {
  const { fichaMaestra, filas } = seleccionarDocumentos(ficha, { ...entrada, mga: "" });
  expect(fichaMaestra.datos.map(d => d.campo)).toEqual(["Nombre del proyecto"]);
  const bloqueosDe = (f: FichaMaestra) => controlEnvio(filas.map(d => ({ ...d, descartado: false, pendientes: [] })), f, true, { clave: "r", hallazgos: [], error: false }).bloqueos;
  expect(bloqueosDe(fichaMaestra)).toEqual([expect.stringMatching(/ID MGA/)]);
  expect(bloqueosDe({ ...fichaMaestra, datos: conDatoDelEquipo(fichaMaestra.datos, "ID MGA", "123", "") })).toEqual([]);
});

it("conserva la identidad confirmada y bloquea cualquier documento aprobado que falte", () => {
  const { fichaMaestra, filas } = seleccionarDocumentos(ficha, entrada);
  expect(fichaMaestra.datos.map(d => d.valor)).toEqual(["Dotación", "123"]);
  expect(filas).toHaveLength(8);
  const documentos = filas.map(f => ({ ...f, descartado: false, pendientes: [] }));
  const revision = { clave: "r", hallazgos: [], error: false };
  expect(controlEnvio(documentos, ficha, true, revision).bloqueos).not.toEqual([]);
  expect(controlEnvio(documentos, fichaMaestra, true, revision).bloqueos).toEqual([]);
  for (const fila of documentos) {
    expect(controlEnvio(documentos.filter(f => f !== fila), fichaMaestra, true, revision).bloqueos.length).toBeGreaterThan(0);
  }
});
