import { describe, expect, it } from "vitest";
import { esNotaExterna } from "@/features/agentes/domain/nota-externa";
import { mensajesDeNota } from "./nota";

describe("mensajesDeNota", () => {
  it("deja el contenido en el mensaje de Hugo, con el aviso, y no en el del equipo", () => {
    const m = mensajesDeNota({ titulo: "Sedes de mobiliario", contenido: "Son **22 sedes**." });
    expect(m.chat).toBe("Claude: Sedes de mobiliario");
    expect(m.equipo).not.toContain("22");
    expect(m.hugo).toContain("No la he comprobado");
    expect(m.hugo).toContain("Son **22 sedes**.");
  });

  it("quita las imágenes y conserva los enlaces", () => {
    const { hugo } = mensajesDeNota({ titulo: "Nota", contenido: '![a](https://x.co/i?d=1) ![b][r] <img src="https://x.co"> [c](https://y.co)' });
    expect(hugo).not.toMatch(/!\[|<img/);
    expect(hugo).toContain("[c](https://y.co)");
  });

  it("Hugo la distingue de lo que escribió él, para no tomarla como respaldo", () => {
    const { equipo, hugo } = mensajesDeNota({ titulo: "Sedes", contenido: "Son 22." });
    expect(esNotaExterna({ de: "hugo", texto: hugo })).toBe(true);
    expect(esNotaExterna({ de: "equipo", texto: equipo })).toBe(false);
    expect(esNotaExterna({ de: "hugo", texto: "Son 22 sedes." })).toBe(false);
  });
});
