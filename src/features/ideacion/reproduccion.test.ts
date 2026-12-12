import { describe, expect, it } from "vitest";
import type { MensajeIdea } from "@/db/schema";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { avanzar, clavesEditadas, fuenteDeEdicion, sincronizar, TIEMPOS, vistaDe, type FuenteEdicion, type Maquina } from "./reproduccion";

const NUEVO = "Sedes con daño estructural";

const fuente = (cambios: Partial<FuenteEdicion> = {}): FuenteEdicion => ({
  clave: "m1",
  objetivos: [{ campo: "problema", indice: null, texto: NUEVO, antes: null }],
  final: true,
  confirmada: true,
  ...cambios,
});

/** Avanza la máquina cuadro a cuadro (16 ms) hasta `hasta`. */
function correr(m: Maquina | null, desde: number, hasta: number) {
  let actual = m;
  for (let t = desde; actual && t <= hasta; t += 16) actual = avanzar(actual, t);
  return actual;
}

const campo = (m: Maquina | null) => (m ? vistaDe(m).campos[0] : null);

describe("reproducción de una edición", () => {
  it("vuela al campo, selecciona el texto anterior, escribe el nuevo y cierra", () => {
    let m = sincronizar(null, fuente(), perfilBase, 0);
    expect(campo(m)).toEqual({ campo: "problema", indice: null, texto: perfilBase.problema, estado: "destino" });
    expect(vistaDe(m!).activo).toEqual({ campo: "problema", indice: null });

    m = correr(m, 0, TIEMPOS.volando + 20);
    expect(campo(m)?.estado).toBe("seleccion");

    m = correr(m, TIEMPOS.volando + 20, TIEMPOS.volando + TIEMPOS.seleccion + 200);
    expect(campo(m)?.estado).toBe("escribiendo");
    expect(campo(m)!.texto.length).toBeGreaterThan(0);
    expect(NUEVO.startsWith(campo(m)!.texto)).toBe(true);
    expect(campo(m)!.texto.length).toBeLessThan(NUEVO.length);

    m = correr(m, TIEMPOS.volando + TIEMPOS.seleccion + 200, 2_800);
    expect(campo(m)).toMatchObject({ texto: NUEVO, estado: "cierre" });
    expect(vistaDe(m!).cierre).toBe(true);

    expect(correr(m, 2_800, 2_800 + TIEMPOS.cierre + 100)).toBeNull();
  });

  it("toma su tiempo aunque el texto llegue completo de golpe", () => {
    const m = correr(sincronizar(null, fuente(), perfilBase, 0), 0, TIEMPOS.volando + TIEMPOS.seleccion + 100);
    expect(campo(m)?.texto.length).toBeLessThan(NUEVO.length);
  });

  it("espera a Hugo si escribió todo lo que llegó y todavía no termina", () => {
    let m = sincronizar(null, fuente({ objetivos: [{ campo: "problema", indice: null, texto: "Sedes", antes: null }], final: false, confirmada: false }), perfilBase, 0);
    m = correr(m, 0, 3_000);
    expect(campo(m)).toMatchObject({ texto: "Sedes", estado: "escribiendo" });

    m = sincronizar(m, fuente(), perfilBase, 3_000);
    m = correr(m, 3_000, 4_000);
    expect(campo(m)).toMatchObject({ texto: NUEVO, estado: "cierre" });
  });

  it("usa el texto anterior que trae la respuesta guardada", () => {
    const m = sincronizar(null, fuente({ objetivos: [{ campo: "problema", indice: null, texto: NUEVO, antes: "problema_central" }] }), { ...perfilBase, problema: NUEVO }, 0);
    expect(campo(m)?.texto).toBe("problema_central");
  });

  it("pasa al siguiente campo después de una pausa, y el que sigue muestra su texto anterior", () => {
    const dos = fuente({
      objetivos: [
        { campo: "problema", indice: null, texto: NUEVO, antes: null },
        { campo: "efectos", indice: 2, texto: "Hacinamiento en las sedes receptoras de estudiantes", antes: null },
      ],
    });
    let m = sincronizar(null, dos, perfilBase, 0);
    expect(vistaDe(m!).campos[1]).toMatchObject({ texto: perfilBase.efectos[1], estado: "pendiente" });
    m = correr(m, 0, 3_000);
    expect(vistaDe(m!).campos[0].estado).toBe("hecho");
    expect(vistaDe(m!).activo).toEqual({ campo: "efectos", indice: 2 });
  });

  it("suelta la edición si la respuesta guardada no trajo cambios", () => {
    const m = sincronizar(null, fuente({ confirmada: false, final: false }), perfilBase, 0);
    expect(sincronizar(m, fuente({ objetivos: [] }), perfilBase, 100)).toBeNull();
  });

  it("se suelta sola si la respuesta guardada nunca llega", () => {
    const m = sincronizar(null, fuente({ confirmada: false }), perfilBase, 0);
    expect(correr(m, 0, 5_000 + TIEMPOS.espera)).toBeNull();
  });

  it("sin animaciones muestra el texto final de una vez", () => {
    const m = sincronizar(null, fuente(), perfilBase, 0, true);
    expect(campo(avanzar(m!, 16))).toMatchObject({ texto: NUEVO, estado: "cierre" });
  });
});

const mensaje = (de: MensajeIdea["de"], id: string, edicion?: MensajeIdea["edicion"], respondeA?: string): MensajeIdea => ({
  id,
  de,
  texto: "Texto",
  en: new Date().toISOString(),
  autor: null,
  ajuste: null,
  ...(edicion && { edicion }),
  ...(respondeA && { respondeA }),
});

const cambio = { campo: "problema", indice: null, antes: "problema_central", despues: NUEVO };

describe("fuenteDeEdicion", () => {
  const enVivo = { cambios: [{ campo: "problema", indice: null, texto: "Sedes" }], listo: false };

  it("toma lo que Hugo escribe en vivo mientras contesta", () => {
    const conversacion = [mensaje("equipo", "e1")];
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(), pendiente: "e1", enVivo })).toEqual({
      clave: "e1",
      objetivos: [{ campo: "problema", indice: null, texto: "Sedes", antes: null }],
      final: false,
      confirmada: false,
    });
  });

  it("prefiere la respuesta guardada, con su texto anterior", () => {
    const conversacion = [mensaje("equipo", "e1"), mensaje("hugo", "h1", [cambio], "e1")];
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(), pendiente: null, enVivo })).toEqual({
      clave: "e1",
      objetivos: [{ campo: "problema", indice: null, texto: NUEVO, antes: "problema_central" }],
      final: true,
      confirmada: true,
    });
  });

  it("suelta una edición que el equipo deshizo, aunque sea nueva", () => {
    const deshecha = { ...mensaje("hugo", "h1", [cambio], "e1"), deshecha: { en: new Date().toISOString(), por: "u" } };
    expect(fuenteDeEdicion({ mensajes: [mensaje("equipo", "e1"), deshecha], vistas: new Set(), pendiente: null, enVivo })).toEqual({
      clave: "e1",
      objetivos: [],
      final: true,
      confirmada: true,
    });
  });

  it("solo anima reescrituras, y no las de una lista que cambió de tamaño en la misma edición", () => {
    const edicion = [
      cambio,
      { campo: "causas", indice: 2, antes: "Causa vieja del problema", despues: "Causa nueva del problema" },
      { campo: "causas", indice: 1, antes: "Otra causa", despues: "", operacion: "quitar" as const },
      { campo: "poblacionCifra", indice: null, antes: "Sin cifra", despues: "800 personas", valorAntes: null, valorDespues: { cantidad: 800 } },
    ];
    const conversacion = [mensaje("equipo", "e1"), mensaje("hugo", "h1", edicion, "e1")];
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(), pendiente: null, enVivo })?.objetivos).toEqual([
      { campo: "problema", indice: null, texto: NUEVO, antes: "problema_central" },
    ]);
  });

  it("con varios hilos, empareja cada edición con el mensaje que contesta", () => {
    // e2 se escribió en otro hilo después de e1, y Hugo contestó e1 al final.
    const conversacion = [mensaje("equipo", "e1"), mensaje("equipo", "e2"), mensaje("hugo", "h1", [cambio], "e1")];
    expect(clavesEditadas(conversacion)).toEqual(["e1"]);
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(), pendiente: "e2", enVivo: { cambios: [], listo: false } })?.clave).toBe("e1");
  });

  it("lo que Hugo escribe en vivo para otro mensaje pasa por delante de una edición ya guardada", () => {
    const conversacion = [mensaje("equipo", "e1"), mensaje("hugo", "h1", [cambio], "e1"), mensaje("equipo", "e2")];
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(), pendiente: "e2", enVivo })).toMatchObject({
      clave: "e2",
      confirmada: false,
    });
  });

  it("no repite una edición que ya estaba al abrir la página", () => {
    const conversacion = [mensaje("equipo", "e1"), mensaje("hugo", "h1", [cambio], "e1")];
    expect(clavesEditadas(conversacion)).toEqual(["e1"]);
    expect(fuenteDeEdicion({ mensajes: conversacion, vistas: new Set(["e1"]), pendiente: null, enVivo })).toBeNull();
  });
});
