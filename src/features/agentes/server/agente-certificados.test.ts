import { describe, expect, it } from "vitest";
import type { AccionMensajeFase } from "@/db/schema";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { vaConTarjeta } from "../domain/propuestas";
import { certificadosEnIdeacion, herramientasCertificados, seccionCertificados } from "./agente-certificados";

const paquete = (cambios: object = {}) => ({ plan: null, certificados: [], desactualizado: false, ...cambios }) as unknown as ContextoFase["certificados"];
const contexto = (certificados = paquete(), proyecto: object = {}) =>
  ({ proyecto: { modalidad: "oxi_reconstruccion", estado: "en_revision", ...proyecto }, documentos: [{ nombre: "Anexo.xlsx" }], certificados }) as unknown as ContextoFase;
const propuesta = { estado: "listo", updatedAt: new Date(), error: null, fichaMaestra: { seleccion: { propuestas: [] } } };

async function preparar(ctx: ContextoFase, entrada: { dichoPorElEquipo?: string; rehacer?: boolean } = {}) {
  let accion: Omit<AccionMensajeFase, "lanzada" | "confirmacion"> | null = null;
  const registro = {
    anotar: (nueva: NonNullable<typeof accion>) => {
      accion = nueva;
      return { ok: true, aviso: "Queda como tarjeta" };
    },
    actual: () => null,
  };
  const salida = await herramientasCertificados(ctx, registro).prepararCertificados.execute!(entrada, { toolCallId: "t", messages: [], context: undefined } as never);
  return { salida, accion: accion as AccionMensajeFase | null };
}

describe("certificados en el chat", () => {
  it("cuenta qué documentos lleva el paquete y en qué va", () => {
    const texto = seccionCertificados(contexto());
    expect(texto).toContain("Certificado de afectación");
    expect(texto).toContain("Certificado de plan de vida o etnodesarrollo");
    expect(texto).toContain("nadie ha preparado la propuesta");
    expect(seccionCertificados(contexto(paquete({ plan: propuesta })))).toContain("espera que el equipo la confirme");
  });

  it("agrupa los documentos por estado y omite los que el equipo quitó", () => {
    const fila = (ambito: string, estado: string, descartado = false) => ({ tipo: "alcalde", ambito, estado, descartado, updatedAt: new Date(0) });
    const texto = seccionCertificados(contexto(paquete({ certificados: [fila("Apía", "listo"), fila("Balboa", "fallido"), fila("Guática", "listo", true)] })));
    expect(texto).toContain("Redactados (1): Certificado del alcalde de Apía.");
    expect(texto).toContain("Con error, hay que rehacerlos (1): Certificado del alcalde de Balboa.");
    expect(texto).not.toContain("Guática");
  });

  it("no cuenta como error lo que el equipo va a redactar en Claude", () => {
    const espera = { tipo: "alcalde", ambito: "Apía", estado: "fallido", error: "Espera a que lo redacten en Claude.", descartado: false, updatedAt: new Date(0) };
    const texto = seccionCertificados(contexto(paquete({ certificados: [espera] })));
    expect(texto).toContain("redactar en Claude, no hay error (1): Certificado del alcalde de Apía.");
    expect(texto).not.toContain("Con error");
  });

  it("propone el paquete con una tarjeta que espera confirmación", async () => {
    const { accion } = await preparar(contexto(), { dichoPorElEquipo: " Firma el gobernador encargado " });
    expect(accion).toEqual({ tipo: "preparar_certificados", indicaciones: "Firma el gobernador encargado" });
    expect(vaConTarjeta("preparar_certificados")).toBe(true);
  });

  it("no reemplaza una propuesta vigente salvo que se lo pidan", async () => {
    const vigente = contexto(paquete({ plan: propuesta }));
    expect((await preparar(vigente)).accion).toBeNull();
    expect((await preparar(vigente, { rehacer: true })).accion).toMatchObject({ forzar: true });
  });

  it("no la propone sin paquete ni con el proyecto cerrado", async () => {
    expect((await preparar(contexto(paquete(), { modalidad: "oxi_tradicional" }))).accion).toBeNull();
    expect((await preparar(contexto(paquete(), { estado: "radicado" }))).accion).toBeNull();
    expect(seccionCertificados(contexto(paquete(), { modalidad: "oxi_tradicional" }))).toContain("no tiene paquete");
  });

  it("en Ideación lleva la herramienta solo si el paquete se puede preparar", () => {
    const registro = { anotar: () => ({ error: "" }), actual: () => null };
    const con = (modalidad: string | null) => certificadosEnIdeacion(contexto(paquete(), { modalidad, estado: "ideacion" }), registro);
    expect(con("oxi_reconstruccion").herramientas).toHaveProperty("prepararCertificados");
    expect(con("oxi_tradicional").herramientas).toEqual({});
    expect(con(null).herramientas).toEqual({});
    expect(con(null).seccion).toContain("Falta la modalidad");
  });
});
