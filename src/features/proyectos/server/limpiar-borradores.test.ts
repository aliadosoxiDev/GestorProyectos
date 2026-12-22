import { beforeEach, expect, it, vi } from "vitest";

const DIA = 24 * 60 * 60_000;
const AHORA = 100 * DIA;
const { archivos, eliminarArchivos } = vi.hoisted(() => ({ archivos: new Map<string, number>(), eliminarArchivos: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  CARPETA_BORRADORES: "borradores",
  eliminarArchivos,
  listarCarpeta: async (carpeta: string) => {
    const dentro = [...archivos].filter(([ruta]) => ruta.startsWith(`${carpeta}/`));
    const resto = (ruta: string) => ruta.slice(carpeta.length + 1);
    return {
      archivos: dentro.filter(([r]) => !resto(r).includes("/")).map(([ruta, creadoEn]) => ({ ruta, creadoEn })),
      subcarpetas: [...new Set(dentro.filter(([r]) => resto(r).includes("/")).map(([r]) => `${carpeta}/${resto(r).split("/")[0]}`))],
    };
  },
}));

const { borrarBorradorVencido, listarBorradoresVencidos } = await import("./limpiar-borradores");

beforeEach(() => {
  archivos.clear();
  eliminarArchivos.mockReset();
});

it("solo encuentra los borradores sin subidas recientes", async () => {
  archivos.set("borradores/u1/viejo/a.pdf", AHORA - 9 * DIA);
  archivos.set("borradores/u1/renovado/a.pdf", AHORA - 9 * DIA);
  archivos.set("borradores/u1/renovado/b.pdf", AHORA - DIA);
  archivos.set("borradores/u2/viejo/c.pdf", AHORA - 8 * DIA);
  archivos.set("proyecto/a.pdf", 0);
  expect(await listarBorradoresVencidos(AHORA)).toEqual(["borradores/u1/viejo", "borradores/u2/viejo"]);
});

it("no borra un borrador que se renovó después de listarlo", async () => {
  archivos.set("borradores/u1/x/a.pdf", AHORA - 9 * DIA);
  archivos.set("borradores/u1/x/b.pdf", AHORA);
  expect(await borrarBorradorVencido("borradores/u1/x", AHORA)).toBe(0);
  expect(eliminarArchivos).not.toHaveBeenCalled();
});

it("borra en tandas todos los archivos del borrador vencido", async () => {
  for (let i = 0; i < 501; i++) archivos.set(`borradores/u1/x/${i}.pdf`, AHORA - 9 * DIA);
  expect(await borrarBorradorVencido("borradores/u1/x", AHORA)).toBe(501);
  expect(eliminarArchivos.mock.calls.map(([rutas]) => rutas.length)).toEqual([500, 1]);
});
