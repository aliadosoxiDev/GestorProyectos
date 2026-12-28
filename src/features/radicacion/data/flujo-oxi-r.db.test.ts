import { expect, it, vi } from "vitest";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";
import { guardarModeloMga } from "@/features/mga/data/guardar-modelo-mga";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { expedienteMga } from "@/features/mga/data/expediente-mga";
import { sugerirEvidencia } from "@/features/mga/server/capturar-evidencia";
import { resolverEvidencia } from "@/features/mga/actions";
import { guardarPresupuesto } from "@/features/presupuesto/data/guardar-presupuesto";
import { acreditarAfectacion, distribuirPartida, sustentarTerritorio } from "../actions";
import { obtenerInsumosRadicacion } from "./obtener-insumos-radicacion";
import { revisarRadicacion } from "../domain/controles";

const { generar, sesion } = vi.hoisted(() => ({ generar: vi.fn(), sesion: vi.fn() }));
vi.mock("ai", () => ({ generateText: generar, Output: { object: vi.fn() } }));
vi.mock("@/lib/ai/models", () => ({ modeloPorId: vi.fn(), nombreModelo: vi.fn(), muestreoDeterminista: () => ({}) }));
vi.mock("@/lib/auth", () => ({ requireUser: sesion }));
vi.mock("@/inngest/datos-cambiados", () => ({ avisarDatosCambiados: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

it("verifica una sugerencia antes de aplicarla y acredita la distribución solo con evidencia del proyecto", async () => {
  const { id: proyectoId } = await crearProyecto({ estado: "en_formulacion", departamento: "Risaralda", municipios: ["Mistrató"] });
  sesion.mockResolvedValue({ id: await crearUsuario() });
  const { versionId } = await crearDocumentoConVersion(proyectoId);
  const texto = "La población objetivo es de 387 estudiantes. El sismo dañó las mesas de la sede en Mistrató.";
  await guardarTextoDocumento({ versionId, version: 1, estado: "texto", paginas: 1, texto, sha256: "a".repeat(64) });
  expect(await indexarVersion(versionId)).toBeGreaterThan(0);
  await guardarModeloMga({ proyectoId, modelo: modeloCoherente(), version: 0, actualizadoPor: null,
    fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null } });
  const hallazgo = { indice: 2, orden: 0, cantidad: 387, unidad: null, anio: null, fragmento: texto };
  generar.mockResolvedValue({ output: { hallazgos: [hallazgo, { ...hallazgo, cantidad: 999 }] } });
  await sugerirEvidencia(versionId);
  const [doc] = await expedienteMga(proyectoId);
  expect(doc.sugerencias).toHaveLength(1);
  expect((await obtenerModeloMga(proyectoId))?.version).toBe(1);
  const decision = { proyectoId, version: 1, ruta: { dato: "poblacion_objetivo" as const }, propuesta: { ...hallazgo, versionId } };
  expect(await resolverEvidencia(decision)).toBeNull();
  expect(await resolverEvidencia(decision)).toHaveProperty("error");
  expect((await obtenerModeloMga(proyectoId))?.modelo.identificacion.poblacion.objetivo.valor).toBe(387);
  const base = { proyectoId, version: 2, sitioId: "sitio" };
  const registro = { estadoPrevio: "En uso", dano: "Mesas dañadas", registro: "Acta 1",
    intervencion: "Reponer", relacion: "Pérdida de mobiliario" };
  const ajeno = await crearDocumentoConVersion((await crearProyecto()).id);
  const acreditar = (id: string) => acreditarAfectacion({ ...base, afectacion: { ...registro, citas: [{ versionId: id, fragmento: texto }] } });
  expect(await acreditar(ajeno.versionId)).toHaveProperty("error");
  expect(await acreditar(versionId)).toBeNull();
  await guardarPresupuesto({ proyectoId, version: 0, editadoPor: null, cronograma: { actividades: [] }, presupuesto: {
    componentes: [{ id: "c1", nombre: "Dotación", partidas: [{ id: "p", concepto: "Mesa", cantidad: 2, unidad: "unidad",
      cantidadEstimada: false, fuenteCantidad: null, fuentePrecio: null, aplicaIva: false, flete: 0, valorUnitario: 100 }] }],
    gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0, fuenteContingente: null,
  } });
  const repartir = (cantidad: number) => distribuirPartida({ proyectoId, version: 3, versionPresupuesto: 1,
    componenteId: "c1", partidaId: "p", distribucion: [{ sitioId: "sitio", cantidad }] });
  expect(await repartir(3)).toHaveProperty("error");
  expect(await repartir(2)).toBeNull();
  expect(await repartir(1)).toHaveProperty("error");
  const insumos = await obtenerInsumosRadicacion(proyectoId);
  expect(revisarRadicacion(insumos!).controles.find(c => c.codigo === "afectaciones")?.cumple).toBe(true);
  const elegibilidad = async () => revisarRadicacion((await obtenerInsumosRadicacion(proyectoId))!).controles.find(c => c.codigo === "elegibilidad");
  expect(await elegibilidad()).toMatchObject({ cumple: false });
  const sustentar = (fragmento: string, id = versionId) => sustentarTerritorio({ proyectoId, version: 3, citas: [{ versionId: id, fragmento }] });
  expect(await sustentar(texto, ajeno.versionId)).toHaveProperty("error");
  expect(await sustentar("La población objetivo es de 387 estudiantes.")).toEqual({ error: "Cada cita debe nombrar al menos un municipio del proyecto." });
  expect(await sustentar(texto)).toBeNull();
  expect((await elegibilidad())?.detalle).not.toContain("UNGRD (artículo 1");
  expect((await obtenerModeloMga(proyectoId))?.modelo.sitios[0].afectacion?.evento).toBe("Sismo del 10 de agosto de 2026");
});
