import { describe, expect, it } from "vitest";
import { conInicioDeRescate, INICIO_CON_RESCATE, MAX_MS_CONTESTANDO, MAX_MS_TRABAJANDO, pedidoSinTiempo, respuestaSinTiempo, yaEntrego } from "./tiempo-del-turno";
import { MAX_MS_PARA_RETOMAR } from "./retomar-corte";

/** `maxDuration` de src/app/api/inngest/route.ts. */
const LIMITE_DE_VERCEL = 300_000;

describe("el tiempo de un turno", () => {
  it("deja margen para contestar y para guardar antes de que Vercel lo mate", () => {
    expect(MAX_MS_PARA_RETOMAR).toBeLessThan(MAX_MS_TRABAJANDO);
    expect(MAX_MS_CONTESTANDO - MAX_MS_TRABAJANDO).toBeGreaterThanOrEqual(30_000);
    expect(LIMITE_DE_VERCEL - MAX_MS_CONTESTANDO).toBeGreaterThanOrEqual(15_000);
  });

  it("dice una sola vez que el Excel va, lo repita Hugo o no", () => {
    const esperado = `${INICIO_CON_RESCATE}\n\nFalta la gerencia.`;
    expect(conInicioDeRescate("Falta la gerencia.")).toBe(esperado);
    expect(conInicioDeRescate(`${INICIO_CON_RESCATE}\n\nFalta la gerencia.`)).toBe(esperado);
    // A medio escribir tampoco sale dos veces.
    expect(conInicioDeRescate(INICIO_CON_RESCATE.slice(0, 30))).toBe(INICIO_CON_RESCATE);
  });

  it("no manda a seguir si el archivo ya se entregó, y sí si falta corregirlo o solo hay gráficas", () => {
    const entregado = { archivos: ["cronograma.xlsx"], rescatado: false };
    expect(yaEntrego(entregado)).toBe(true);
    expect(pedidoSinTiempo(entregado)).toContain("ni ofrezcas seguir");
    expect(respuestaSinTiempo(entregado)).not.toContain("No alcancé a terminar");
    expect(yaEntrego({ ...entregado, rescatado: true })).toBe(false);
    expect(yaEntrego({ archivos: ["barras.png"], rescatado: false })).toBe(false);
  });

  it("no ofrece un archivo que no hay", () => {
    expect(pedidoSinTiempo({ archivos: [], rescatado: false })).toContain("No quedó ningún archivo listo");
    expect(respuestaSinTiempo({ archivos: [], rescatado: false })).toContain("ni a dejar un archivo");
    expect(respuestaSinTiempo({ archivos: ["a.xlsx"], rescatado: true })).toContain(INICIO_CON_RESCATE);
  });
});
