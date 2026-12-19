import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones, ideaciones, presupuestos, type PerfilIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { armarModelo } from "../domain/armado";
import { guardarModeloMga } from "./guardar-modelo-mga";
import { listarVersionesModeloMga } from "./listar-versiones-modelo-mga";
import { obtenerFuentesModelo } from "./obtener-fuentes-modelo";
import { obtenerModeloMga } from "./obtener-modelo-mga";
import { registrarVersionModeloMga } from "./registrar-version-modelo-mga";

const fuentesVacias = { ideacionId: null, formulacionId: null, presupuestoVersion: null };
const modeloVacio = () => armarModelo({ proyecto: { municipios: ["Pijao"] }, idea: null, formulacion: null, presupuesto: null }, null, new Date());

const perfil = {
  nombre: "Dotación escolar",
  problema: "Aulas sin mobiliario",
  causas: ["Mobiliario deteriorado"],
  efectos: ["Deserción"],
  poblacion: { descripcion: "Estudiantes", cantidad: 120, fuente: null },
  objetivoGeneral: "Aulas dotadas",
  objetivosEspecificos: ["Renovar el mobiliario"],
  alternativa: { descripcion: "", productos: ["Sedes dotadas"] },
  alineacion: [],
} as unknown as PerfilIdea;

describe("modelo MGA contra Postgres", () => {
  it("crea el primero, sube la versión y no pisa un cambio que no se leyó", async () => {
    const proyecto = await crearProyecto();
    expect(await obtenerModeloMga(proyecto.id)).toBeNull();

    const base = { proyectoId: proyecto.id, modelo: modeloVacio(), fuentes: fuentesVacias, actualizadoPor: null };
    expect(await guardarModeloMga({ ...base, version: 0 })).toEqual({ guardado: true, version: 1 });
    // Otro que también creía que no había modelo choca con el índice único.
    expect(await guardarModeloMga({ ...base, version: 0 })).toEqual({ guardado: false });
    expect(await guardarModeloMga({ ...base, version: 1 })).toEqual({ guardado: true, version: 2 });
    expect(await guardarModeloMga({ ...base, version: 1 })).toEqual({ guardado: false });
  });

  it("rechaza un modelo con referencias rotas sin guardar nada", async () => {
    const proyecto = await crearProyecto();
    const modelo = modeloVacio();
    modelo.identificacion.objetivosEspecificos.push({ id: "o1", texto: "Objetivo", causaIds: ["no-existe"] });
    await expect(
      guardarModeloMga({ proyectoId: proyecto.id, modelo, fuentes: fuentesVacias, version: 0, actualizadoPor: null }),
    ).rejects.toThrow(/referencias rotas/);
    expect(await obtenerModeloMga(proyecto.id)).toBeNull();
  });

  it("la foto copia la versión vigente y no cambia cuando el modelo sigue", async () => {
    const proyecto = await crearProyecto();
    const paula = await crearUsuario();
    expect(await registrarVersionModeloMga({ proyectoId: proyecto.id, motivo: "declarar_listo", creadaPor: paula })).toBeNull();

    const modelo = modeloVacio();
    await guardarModeloMga({ proyectoId: proyecto.id, modelo, fuentes: fuentesVacias, version: 0, actualizadoPor: null });
    expect(await registrarVersionModeloMga({ proyectoId: proyecto.id, motivo: "declarar_listo", creadaPor: paula })).toMatchObject({ version: 1 });

    const otro = { ...modelo, identificacion: { ...modelo.identificacion, objetivoGeneral: "Cambiado" } };
    await guardarModeloMga({ proyectoId: proyecto.id, modelo: otro, fuentes: fuentesVacias, version: 1, actualizadoPor: paula });

    const fotos = await listarVersionesModeloMga(proyecto.id);
    expect(fotos).toEqual([{ id: expect.any(String), motivo: "declarar_listo", version: 1, creadaEn: expect.any(Date) }]);
    const guardada = await db.query.versionesModeloMga.findFirst();
    expect(guardada?.modelo.identificacion.objetivoGeneral).toBe("");
    expect(guardada?.creadaPor).toBe(paula);
  });

  it("las fuentes traen la idea aprobada, la formulación aprobada antes que la última y el presupuesto", async () => {
    const proyecto = await crearProyecto();
    await db.insert(ideaciones).values([
      { proyectoId: proyecto.id, estado: "aprobada", perfil },
      { proyectoId: proyecto.id, estado: "rechazada", perfil: { ...perfil, problema: "Otro" } },
    ]);
    const arbol = (centro: string) => ({ centro, causas: [], efectos: [] });
    const documento = (centro: string) => ({ nombreCorto: "", duracionMeses: null, capitulos: [], arbolProblemas: arbol(centro), arbolObjetivos: null, vacios: [] });
    const [aprobada] = await db
      .insert(formulaciones)
      .values({ proyectoId: proyecto.id, estado: "aprobada", documento: documento("Aprobado"), createdAt: new Date(Date.now() - 60_000) })
      .returning();
    await db.insert(formulaciones).values({ proyectoId: proyecto.id, estado: "esperando_revision", documento: documento("Borrador") });
    await db.insert(presupuestos).values({
      proyectoId: proyecto.id,
      version: 4,
      presupuesto: { componentes: [], gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0, fuenteContingente: null },
      cronograma: { actividades: [] },
    });

    const fuentes = await obtenerFuentesModelo(proyecto.id);
    expect(fuentes?.idea?.perfil.problema).toBe("Aulas sin mobiliario");
    expect(fuentes?.formulacion).toEqual({ id: aprobada.id, arbolProblemas: arbol("Aprobado"), arbolObjetivos: null });
    expect(fuentes?.presupuesto?.version).toBe(4);
  });
});
