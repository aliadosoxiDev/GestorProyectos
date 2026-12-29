import { expect, it } from "vitest";
import { db } from "@/db";
import { modelosMga, planesCertificados, presupuestos, type ActivoAlcance, type DiferenciaAlcance, type Presupuesto } from "@/db/schema";
import { confirmarCambioAlcance } from "@/features/alcance/data/confirmar-cambio-alcance";
import { marcarAlDia } from "@/features/alcance/data/marcar-al-dia";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { obtenerAtrasados } from "@/features/alcance/data/obtener-atrasados";
import { proponerCambioAlcance } from "@/features/alcance/data/proponer-cambio-alcance";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { listarCertificados } from "./listar-certificados";
import { obtenerInsumosCertificados } from "./obtener-insumos-certificados";

const sede: ActivoAlcance = { codigo: "166045000001", nombre: "Uno", municipio: "Apía", grupo: null, componentes: [{ nombre: "Portátil", cantidad: 6 }], concepto: "Por visitar", soporte: null };
const nada: DiferenciaAlcance = { entran: [], salen: [], cambian: [], municipios: null };
const haceUnMinuto = () => new Date(Date.now() - 60_000);

it("marca lo que se hizo con el alcance anterior y los certificados dicen por qué quedaron viejos", async () => {
  const [{ id: proyectoId }, id] = await Promise.all([crearProyecto({ estado: "ideacion", departamento: "Risaralda", municipios: ["Apía"] }), crearUsuario()]);
  const proponer = (diferencia: DiferenciaAlcance, revisionBase: number) => proponerCambioAlcance({ proyectoId, origen: "hugo", motivo: "Listado nuevo.", fuente: "sedes.xlsx", diferencia, avisos: [], revisionBase, propuestoPor: null });
  const confirmar = (cambioId: string) => confirmarCambioAlcance({ proyectoId, cambioId, usuario: { id, nombre: "Sara" } });
  const insumosDe = async () => (await obtenerInsumosCertificados({ proyectoId }))!;
  const piezas = async () => (await obtenerAtrasados(proyectoId)).map((a) => a.pieza);

  await db.insert(presupuestos).values({ proyectoId, estado: "listo", presupuesto: { componentes: [] } as unknown as Presupuesto, armandoDesde: haceUnMinuto(), finalizadoEn: new Date() });
  await db.insert(modelosMga).values({ proyectoId, modelo: {} as never, fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: 1 }, createdAt: haceUnMinuto() });
  const antes = await insumosDe();
  expect(antes).toMatchObject({ presupuestoAtrasado: false, cobertura: { municipios: ["Apía"], alcance: [] } });
  await db.insert(planesCertificados).values({
    proyectoId, estado: "listo", finalizadoEn: new Date(),
    fichaMaestra: { datos: [], versiones: [], filasAnexo: 3, huellaInterna: antes.huellaInterna, seleccion: { propuestas: [] } },
  });

  const primero = await proponer({ ...nada, entran: [sede] }, 0);
  // Proponer no deja viejo nada, pero la carpeta avisa.
  expect(await listarCertificados(proyectoId)).toMatchObject({ desactualizado: false, alcance: { cambios: [], porConfirmar: true } });
  expect(await piezas()).toEqual([]);

  expect(await confirmar(primero.id)).toBe("confirmado");
  expect(await listarCertificados(proyectoId)).toMatchObject({ desactualizado: true, alcance: { cambios: ["Listado nuevo. Sedes o activos: 1 entra."], porConfirmar: false } });
  expect(await piezas()).toEqual(["presupuesto", "mga"]);
  const conAlcance = await insumosDe();
  expect(conAlcance).toMatchObject({ presupuestoAtrasado: true, cobertura: { alcance: [sede] } });

  // El concepto de una visita no cambia qué cubre el proyecto: no vuelve viejo el paquete.
  const visita = await proponer({ ...nada, cambian: [{ codigo: sede.codigo, nombre: "Uno", municipio: "Apía", campos: [{ campo: "Concepto", antes: "Por visitar", despues: "Habitable" }], queda: { ...sede, concepto: "Habitable" } }] }, 1);
  expect(await confirmar(visita.id)).toBe("confirmado");
  expect((await obtenerAlcance(proyectoId))?.activos[0].concepto).toBe("Habitable");
  expect((await insumosDe()).huellaInterna).toBe(conAlcance.huellaInterna);

  await marcarAlDia({ proyectoId, pieza: "presupuesto", nombre: "Sara" });
  expect(await piezas()).toEqual(["mga"]);
  await marcarAlDia({ proyectoId, pieza: "mga", nombre: "Paula" });
  expect(await piezas()).toEqual([]);
});
