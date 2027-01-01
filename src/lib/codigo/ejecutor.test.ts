import { describe, expect, it, vi } from "vitest";

const { correrEnVercel } = vi.hoisted(() => ({ correrEnVercel: vi.fn() }));
vi.mock("@/env", () => ({ env: { CODIGO_VERCEL_IMAGEN: "gestor-codigo" } }));
vi.mock("./sandbox-vercel", () => ({ correrEnVercel }));

import { argumentosDocker, ejecutarPython } from "./ejecutor";

describe("argumentosDocker", () => {
  const args = argumentosDocker("hugo-codigo-1", "gestor-proyectos-codigo");
  const valor = (opcion: string) => args[args.indexOf(opcion) + 1];

  it("abre el contenedor sin red, sin privilegios y con límites", () => {
    expect(valor("--network")).toBe("none");
    expect(valor("--cap-drop")).toBe("ALL");
    expect(valor("--security-opt")).toBe("no-new-privileges");
    expect(valor("--memory")).toBe("2g");
    expect(valor("--pids-limit")).toBe("128");
    expect(args).toContain("--read-only");
    expect(args).toContain("--rm");
  });

  it("no monta carpetas ni pasa variables de entorno", () => {
    expect(args.some((a) => /^(-v|--volume|--mount|-e|--env|--env-file)$/.test(a))).toBe(false);
    expect(args.at(-1)).toBe("gestor-proyectos-codigo");
  });
});

describe("ejecutarPython", () => {
  const respuesta = { estado: "ok", salida: "", error: "", archivos: { "r.xlsx": "AQI=" }, omitidos: [] };
  const revision = [{ archivo: "r.xlsx", original: null, graves: [], problemas: ["B2 deja por fuera la fila 9."], avisos: [] }];

  it("trae lo que el corredor encontró en cada archivo", async () => {
    correrEnVercel.mockResolvedValue(JSON.stringify({ ...respuesta, revision }));
    expect(await ejecutarPython({ codigo: "", archivos: [] })).toMatchObject({ archivos: [{ nombre: "r.xlsx", bytes: new Uint8Array([1, 2]) }], revision });
  });

  it("entiende a una imagen anterior, que no lo trae", async () => {
    correrEnVercel.mockResolvedValue(JSON.stringify(respuesta));
    expect(await ejecutarPython({ codigo: "", archivos: [] })).toMatchObject({ estado: "ok", revision: [] });
  });
});
