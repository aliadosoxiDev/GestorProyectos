import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { CODIGO_IMAGEN: "gestor-proyectos-codigo" } }));

import { argumentosDocker } from "./ejecutor";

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
