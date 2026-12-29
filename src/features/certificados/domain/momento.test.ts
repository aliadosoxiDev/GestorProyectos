import { describe, expect, it } from "vitest";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { ESPERA_A_CLAUDE } from "./entrega";
import { avisosPorRevisar, cuentasDelPaquete, momentoDelPaquete, vaEnElZip, type HechosPaquete } from "./momento";

type Doc = HechosPaquete["certificados"][number];
type Plan = NonNullable<HechosPaquete["plan"]>;

const doc = (cambios: Partial<Doc> = {}): Doc => ({
  tipo: "alcalde", ambito: "Apía", estado: "listo", error: null, updatedAt: new Date(), descartado: false,
  versionGeneradaId: "v1", documento: { versionId: "v1" }, pendientes: [], ...cambios,
});
const detenido = () => doc({ estado: "fallido", error: DETENIDO_POR_EL_EQUIPO, documento: null });
const plan = (cambios: Partial<Plan> = {}): Plan => ({
  estado: "listo", updatedAt: new Date(), error: null, avisos: [], revision: { hallazgos: [] },
  fichaMaestra: { datos: [], seleccion: { propuestas: [], aprobadas: [] } }, ...cambios,
});
const porConfirmar = plan({ fichaMaestra: { datos: [], seleccion: { propuestas: [] } } });
const paquete = (cambios: Partial<HechosPaquete> = {}): HechosPaquete => ({
  plan: plan(), certificados: [doc()], desactualizado: false, alcance: { porConfirmar: false }, control: { bloqueos: [] }, ...cambios,
});
const viejo = new Date(Date.now() - 60 * 60_000);

describe("el momento del paquete", () => {
  it("el trabajo de Hugo manda, aunque cambie el alcance o quede desactualizado", () => {
    const cambios = { desactualizado: true, alcance: { porConfirmar: true } };
    expect(momentoDelPaquete(paquete({ ...cambios, plan: plan({ estado: "redactando" }) }))).toBe("preparando");
    expect(momentoDelPaquete(paquete({ ...cambios, certificados: [doc({ estado: "pendiente" })] }))).toBe("redactando");
  });

  it("primero se resuelve el alcance y después lo desactualizado", () => {
    expect(momentoDelPaquete(paquete({ desactualizado: true, alcance: { porConfirmar: true } }))).toBe("alcance_por_confirmar");
    const puntos = doc({ pendientes: [{ texto: "Revisar la matrícula", clase: "equipo" }] });
    expect(momentoDelPaquete(paquete({ desactualizado: true, certificados: [puntos, detenido()] }))).toBe("desactualizado");
    expect(momentoDelPaquete(paquete({ desactualizado: true, plan: porConfirmar }))).toBe("desactualizado");
  });

  it("una preparación detenida, fallida o caída pide volver a preparar", () => {
    expect(momentoDelPaquete(paquete({ plan: plan({ estado: "fallido", fichaMaestra: null }) }))).toBe("preparacion_fallida");
    expect(momentoDelPaquete(paquete({ plan: plan({ estado: "redactando", updatedAt: viejo }) }))).toBe("preparacion_fallida");
  });

  it("sin propuesta y por confirmar valen también con Word anteriores", () => {
    expect(momentoDelPaquete(paquete({ plan: null, certificados: [] }))).toBe("sin_propuesta");
    expect(momentoDelPaquete(paquete({ plan: plan({ fichaMaestra: null }) }))).toBe("sin_propuesta");
    expect(momentoDelPaquete(paquete({ plan: porConfirmar }))).toBe("por_confirmar");
  });

  it("lo que espera a Claude va antes que lo que quedó sin terminar", () => {
    const enClaude = doc({ estado: "fallido", error: ESPERA_A_CLAUDE, documento: null });
    expect(momentoDelPaquete(paquete({ certificados: [doc(), detenido(), enClaude] }))).toBe("espera_a_claude");
    expect(momentoDelPaquete(paquete({ certificados: [doc(), detenido()] }))).toBe("incompleto");
    expect(momentoDelPaquete(paquete({ certificados: [doc({ estado: "pendiente", updatedAt: viejo })] }))).toBe("incompleto");
  });

  it("solo está listo cuando no queda nada por revisar", () => {
    expect(momentoDelPaquete(paquete())).toBe("listo");
    const deLaEntidad = doc({ pendientes: [{ texto: "Nombre de quien firma", clase: "entidad" }] });
    expect(momentoDelPaquete(paquete({ certificados: [deLaEntidad] }))).toBe("listo");
    for (const cambio of [
      { control: { bloqueos: ["Falta completar la revisión cruzada."] } },
      { certificados: [doc({ pendientes: [{ texto: "Dos matrículas", clase: "firma" as const }] })] },
      { plan: plan({ revision: { hallazgos: ["Cifras distintas"] } }) },
      { plan: plan({ avisos: ["Un PDF no tiene texto"] }) },
      { plan: plan({ fichaMaestra: { datos: [], seleccion: { propuestas: [], aprobadas: [] }, pendientes: ["Conciliar el presupuesto"] } }) },
    ]) expect(momentoDelPaquete(paquete(cambio))).toBe("por_revisar");
  });
});

describe("las cuentas del paquete", () => {
  it("separa lo detenido, lo que falló y lo quitado", () => {
    const cuentas = cuentasDelPaquete([
      doc({ pendientes: [{ texto: "a", clase: "firma" }, { texto: "b", clase: "equipo" }, { texto: "c", clase: "entidad" }] }),
      detenido(), detenido(), doc({ estado: "fallido", error: "Sin respuesta", documento: null }), doc({ descartado: true }),
    ]);
    expect(cuentas).toMatchObject({ total: 4, conWord: 1, enZip: 1, faltan: 3, detenidos: 2, enClaude: 0, otros: 1, puntos: 2, documentosConPuntos: 1, deFirma: 1 });
  });

  it("un Word reemplazado a mano no va en el ZIP", () => {
    expect(vaEnElZip(doc())).toBe(true);
    expect(vaEnElZip(doc({ documento: { versionId: "v2" } }))).toBe(false);
    expect(vaEnElZip(doc({ descartado: true }))).toBe(false);
  });

  it("el ID MGA que ya está en la ficha cierra su aviso", () => {
    const avisos = ["Falta sustentar el dato de la ficha maestra “ID MGA”.", "Un PDF no tiene texto"];
    const datos = [{ campo: "ID MGA", valor: "1", fuente: "Ficha del proyecto", ubicacion: "ID MGA", versionId: null }];
    expect(avisosPorRevisar({ avisos, fichaMaestra: { datos } })).toEqual(["Un PDF no tiene texto"]);
    expect(avisosPorRevisar({ avisos, fichaMaestra: { datos: [] } })).toEqual(avisos);
  });
});
