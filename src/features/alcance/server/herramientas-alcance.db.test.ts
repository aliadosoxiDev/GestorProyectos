import { eq } from "drizzle-orm";
import type { ToolSet } from "ai";
import * as XLSX from "xlsx";
import { expect, it, vi } from "vitest";
import { db } from "@/db";
import { cambiosAlcance, proyectos } from "@/db/schema";
import { crearEvaluacion, crearProyecto, crearUsuario } from "@test/db/fixtures";

const libros = new Map<string, unknown[][]>();
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<object>()),
  descargarDocumento: async (ruta: string) => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(libros.get(ruta)!), "Sedes");
    return XLSX.write(libro, { type: "array", bookType: "xlsx" });
  },
}));
vi.mock("@/db/expediente", async (original) => ({
  ...(await original<object>()),
  expedienteConMetadatos: async () => [...libros.keys()].map((nombre) => ({ id: nombre, nombre, storagePath: nombre })),
}));

import { confirmarCambioAlcance } from "../data/confirmar-cambio-alcance";
import { descartarCambioAlcance } from "../data/descartar-cambio-alcance";
import { listarCambiosAlcance } from "../data/listar-cambios-alcance";
import { obtenerAlcance } from "../data/obtener-alcance";
import { herramientasAlcance } from "./herramientas-alcance";
import { contextoAlcance } from "./texto-alcance";

const ENCABEZADO = ["Municipio", "Sede", "DANE", "Portátiles", "Concepto"];
libros.set("inicial.xlsx", [ENCABEZADO, ["APIA", "Uno", 166045000001, 6, "Por visitar"], ["BALBOA", "Dos", 166075000002, 3, "Habitable"], ["APIA", "Tres", 166045000003, 4, "Habitable"]]);
libros.set("visitas.xlsx", [ENCABEZADO, ["APIA", "Uno", 166045000001, null, "Habitable"]]);
libros.set("escritorio.xlsx", [ENCABEZADO, ["APIA", "Cuatro", 166045000004, 12, "Habitable"]]);

const lectura = (documento: string, modo: string) => ({
  documento, hoja: null, modo, filtro: [], motivo: "Listado de la Secretaría", fuente: documento, municipiosDeLaFicha: null,
  columnas: { codigo: "DANE", nombre: "Sede", municipio: "Municipio", grupo: null, concepto: "Concepto", soporte: null },
  componentes: modo === "completo" ? [{ nombre: "Portátil", columnaNombre: null, columnaCantidad: "Portátiles", porConfirmar: false }] : [],
});
const SACAR_BALBOA = { sacarMunicipios: ["Balboa"], sacarCodigos: [], sacarComponentes: [], ponerCantidades: [], municipiosDeLaFicha: null, motivo: "Balboa ya estaba dotado", fuente: "Paula, 23 de diciembre" };

async function preparar() {
  const [proyecto, id] = await Promise.all([crearProyecto({ estado: "ideacion", departamento: "Risaralda", municipios: ["Apía", "Balboa"] }), crearUsuario()]);
  const usuario = { id, nombre: "Sara" };
  const correr = (nombre: string, entrada: unknown) =>
    (herramientasAlcance(proyecto.id, { origen: "claude", usuarioId: id }) as ToolSet)[nombre].execute!(entrada, { toolCallId: "t", messages: [], context: undefined }) as Promise<Record<string, unknown>>;
  const ultimo = async () => (await listarCambiosAlcance(proyecto.id))[0];
  const confirmar = async (cambioId?: string) => confirmarCambioAlcance({ proyectoId: proyecto.id, cambioId: cambioId ?? (await ultimo()).id, usuario });
  return { proyecto, usuario, correr, ultimo, confirmar };
}

it("del listado inicial a sacar un municipio y recibir las visitas nuevas", async () => {
  const { proyecto, correr, ultimo, confirmar } = await preparar();
  expect(await contextoAlcance(proyecto.id)).toContain("ALCANCE SIN DEFINIR");

  expect(await correr("proponerAlcanceDesdeLibro", lectura("inicial.xlsx", "completo"))).toMatchObject({ propuesto: true, quedaria: { sedesOActivos: 3, componentes: [{ nombre: "Portátil", cantidad: 13 }] } });
  // Proponer no cambia nada.
  expect(await obtenerAlcance(proyecto.id)).toMatchObject({ activos: [], revision: 0 });
  expect(await contextoAlcance(proyecto.id)).toContain("SIN CONFIRMAR");
  expect(await confirmar()).toBe("confirmado");
  expect(await confirmar()).toBe("ya_resuelto");

  expect(await correr("proponerCambioAlcance", SACAR_BALBOA)).toMatchObject({ propuesto: true, salen: ["Dos (Balboa)"] });
  expect(await confirmar()).toBe("confirmado");
  const [ficha] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
  expect(ficha.municipios).toEqual(["Apía"]);

  await correr("proponerAlcanceDesdeLibro", lectura("visitas.xlsx", "actualizar"));
  expect((await ultimo()).diferencia).toMatchObject({ entran: [], salen: [], cambian: [{ nombre: "Uno", campos: [{ campo: "Concepto", antes: "Por visitar", despues: "Habitable" }] }] });
  expect(await confirmar()).toBe("confirmado");

  const vigente = await correr("leerAlcance", {});
  expect(vigente).toMatchObject({ sedesOActivos: 2, componentes: [{ cantidad: 10 }], concepto: [{ valor: "Habitable", activos: 2 }] });
  expect((vigente.decisiones as { decidio: string }[]).map((d) => d.decidio)).toEqual(["Sara", "Sara", "Sara"]);
  expect(await contextoAlcance(proyecto.id)).toContain("CONFIRMADO POR EL EQUIPO");
  expect(await correr("proponerAlcanceDesdeLibro", lectura("visitas.xlsx", "actualizar"))).toMatchObject({ sinCambios: true });
});

it("corrige los municipios de la ficha aunque no haya sedes cargadas", async () => {
  const { proyecto, correr, confirmar } = await preparar();
  await correr("proponerCambioAlcance", SACAR_BALBOA);
  expect(await confirmar()).toBe("confirmado");
  expect(await obtenerAlcance(proyecto.id)).toMatchObject({ activos: [], proyecto: { municipios: ["Apía"] } });
});

it("no aplica una propuesta que quedó atrás ni repite la misma", async () => {
  const { proyecto, usuario, correr, ultimo, confirmar } = await preparar();
  await correr("proponerCambioAlcance", SACAR_BALBOA);
  const vieja = await ultimo();
  expect(await correr("proponerCambioAlcance", SACAR_BALBOA)).toHaveProperty("aviso");
  expect(await db.select().from(cambiosAlcance).where(eq(cambiosAlcance.proyectoId, proyecto.id))).toHaveLength(1);

  await correr("proponerAlcanceDesdeLibro", lectura("inicial.xlsx", "completo"));
  expect(await confirmar()).toBe("confirmado");
  expect(await confirmar(vieja.id)).toBe("desactualizado");
  expect(await descartarCambioAlcance({ proyectoId: proyecto.id, cambioId: vieja.id, usuario })).toBe(true);
  expect((await obtenerAlcance(proyecto.id))?.proyecto.municipios).toEqual(["Apía", "Balboa"]);
});

it("dos libros con sedes distintas se confirman en cualquier orden, y si tocan la misma sede, no", async () => {
  const { proyecto, correr, ultimo, confirmar } = await preparar();
  await correr("proponerAlcanceDesdeLibro", lectura("inicial.xlsx", "completo"));
  const primero = await ultimo();
  expect(await correr("proponerAlcanceDesdeLibro", lectura("escritorio.xlsx", "agregar"))).toHaveProperty("otrosPorConfirmar");
  const segundo = await ultimo();
  await correr("proponerAlcanceDesdeLibro", { ...lectura("visitas.xlsx", "agregar") });
  const choca = await ultimo();
  expect(await confirmar(segundo.id)).toBe("confirmado");
  expect(await confirmar(primero.id)).toBe("confirmado");
  expect(await confirmar(choca.id)).toBe("desactualizado");
  expect(await obtenerAlcance(proyecto.id)).toMatchObject({ revision: 2, activos: { length: 4 } });
});

it("dos personas que confirman a la vez lo aplican una sola vez", async () => {
  const { correr, ultimo, confirmar } = await preparar();
  await correr("proponerAlcanceDesdeLibro", lectura("inicial.xlsx", "completo"));
  const { id } = await ultimo();
  expect((await Promise.all([confirmar(id), confirmar(id)])).sort()).toEqual(["confirmado", "ya_resuelto"]);
});

it("respeta la ficha de un proyecto evaluado y el alcance de uno cerrado", async () => {
  const { proyecto, correr, confirmar } = await preparar();
  await correr("proponerCambioAlcance", SACAR_BALBOA);
  await crearEvaluacion(proyecto.id);
  expect(await correr("proponerCambioAlcance", SACAR_BALBOA)).toHaveProperty("error");
  expect(await confirmar()).toBe("ficha_cerrada");
  await db.update(proyectos).set({ estado: "listo" }).where(eq(proyectos.id, proyecto.id));
  expect(await confirmar()).toBe("cerrado");
  expect(await correr("proponerAlcanceDesdeLibro", lectura("inicial.xlsx", "completo"))).toHaveProperty("error");
});
