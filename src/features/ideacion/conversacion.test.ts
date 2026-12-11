import { describe, expect, it } from "vitest";
import type { MensajeIdea } from "@/db/schema";
import {
  cadenaDeVersiones,
  limpiarOpciones,
  MAX_MENSAJES_HISTORIA,
  MAX_OPCIONES,
  MAX_TEXTO_MENSAJE,
  notaDeEdicion,
  pasoDelAjuste,
  respuestaGuardada,
  textoHistoria,
  type VersionEnCadena,
} from "./conversacion";

const version = (valores: Partial<VersionEnCadena> & Pick<VersionEnCadena, "id">): VersionEnCadena => ({
  basadaEn: null,
  estado: "rechazada",
  origen: "equipo",
  ajustadaDesdeHilo: false,
  indicaciones: null,
  comentarioRevision: null,
  nombre: null,
  conversacion: [],
  ...valores,
});

const mensaje = (de: MensajeIdea["de"], texto: string, ajuste: string | null = null): MensajeIdea => ({
  id: crypto.randomUUID(),
  de,
  texto,
  en: "2026-12-10T17:00:00Z",
  autor: null,
  ajuste,
});

describe("cadenaDeVersiones", () => {
  it("sigue basadaEn desde la actual hasta la primera, sin incluir la actual ni versiones sueltas", () => {
    const versiones = [
      version({ id: "a" }),
      version({ id: "suelta" }),
      version({ id: "b", basadaEn: "a" }),
      version({ id: "c", basadaEn: "b" }),
    ];
    expect(cadenaDeVersiones("c", versiones).map((v) => v.id)).toEqual(["a", "b"]);
  });

  it("marca las versiones de las que Hugo lanzó la siguiente desde el hilo", () => {
    const versiones = [
      version({ id: "a" }),
      version({ id: "b", basadaEn: "a", origen: "hilo" }),
      version({ id: "c", basadaEn: "b", origen: "revision" }),
    ];
    expect(cadenaDeVersiones("c", versiones).map((v) => [v.id, v.ajustadaDesdeHilo])).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("no se cuelga con un ciclo", () => {
    const versiones = [version({ id: "a", basadaEn: "b" }), version({ id: "b", basadaEn: "a" })];
    expect(cadenaDeVersiones("a", versiones).map((v) => v.id)).toEqual(["b"]);
  });

  it("es vacía para una idea que no viene de otra", () => {
    expect(cadenaDeVersiones("a", [version({ id: "a" })])).toEqual([]);
  });
});

describe("textoHistoria", () => {
  it("es vacío sin versiones anteriores", () => {
    expect(textoHistoria([])).toBe("");
  });

  it("cuenta lo pedido, lo hablado y los ajustes de cada versión", () => {
    const texto = textoHistoria([
      version({
        id: "a",
        nombre: "Dotación de sedes rurales",
        indicaciones: "Enfocarse en la zona rural",
        conversacion: [
          mensaje("equipo", "¿De dónde sale la población?"),
          mensaje("hugo", "Del DANE."),
          mensaje("equipo", "Cámbialo a Planadas"),
          mensaje("hugo", "Listo, lo cambio.", "Localizar el proyecto en Planadas"),
        ],
        comentarioRevision: "Localizar el proyecto en Planadas",
        ajustadaDesdeHilo: true,
      }),
      version({ id: "b", basadaEn: "a", estado: "rechazada", comentarioRevision: "Bajar el alcance" }),
    ]);

    expect(texto).toContain("Versión 1: «Dotación de sedes rurales»");
    expect(texto).toContain("Pedido con que se ideó: Enfocarse en la zona rural");
    expect(texto).toContain("Equipo: ¿De dónde sale la población?");
    expect(texto).toContain("Hugo: Del DANE.");
    expect(texto).toContain("(Hugo lanzó otra versión con este ajuste: Localizar el proyecto en Planadas)");
    // El ajuste lanzado desde el hilo no se repite como revisión.
    expect(texto).not.toContain("El equipo pidió ajustes: Localizar");
    expect(texto).toContain("Versión 2\nEl equipo pidió ajustes: Bajar el alcance");
  });

  it("se queda con los mensajes más recientes y avisa cuántos omitió", () => {
    const muchos = Array.from({ length: MAX_MENSAJES_HISTORIA + 5 }, (_, n) => mensaje("equipo", `m${n}`));
    const texto = textoHistoria([version({ id: "a", conversacion: muchos })]);
    expect(texto).toContain("(5 mensajes anteriores omitidos)");
    expect(texto).not.toContain("Equipo: m4\n");
    expect(texto).toContain(`Equipo: m${MAX_MENSAJES_HISTORIA + 4}`);
  });
});

describe("respuestaGuardada", () => {
  it("devuelve la respuesta de Hugo que sigue al mensaje", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    const respuesta = mensaje("hugo", "Del DANE.");
    expect(respuestaGuardada([pregunta, respuesta], pregunta.id)).toBe(respuesta);
  });

  it("es null si Hugo todavía no contesta o el mensaje no está", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    expect(respuestaGuardada([pregunta], pregunta.id)).toBeNull();
    expect(respuestaGuardada([pregunta, mensaje("hugo", "Del DANE.")], "otro")).toBeNull();
  });

  it("no cuenta un aviso de error como respuesta", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    const aviso = { ...mensaje("hugo", "No me llegó tu mensaje."), error: true };
    expect(respuestaGuardada([pregunta, aviso], pregunta.id)).toBeNull();
  });

  it("no toma la respuesta a un mensaje anterior", () => {
    const viejo = mensaje("equipo", "¿De dónde sale la población?");
    const nuevo = mensaje("equipo", "¿Y el costo?");
    expect(respuestaGuardada([viejo, mensaje("hugo", "Del DANE."), nuevo], nuevo.id)).toBeNull();
  });
});

describe("pasoDelAjuste", () => {
  it("revisa la idea si sigue esperando revisión", () => {
    expect(pasoDelAjuste({ id: "a", estado: "esperando_revision" }, "a")).toBe("revisar");
  });

  it("crea la versión sin revisar si la idea ya está aprobada, aunque la aprobaran mientras Hugo escribía", () => {
    expect(pasoDelAjuste({ id: "a", estado: "aprobada" }, "a")).toBe("crear");
  });

  it("no lanza nada si hay una versión más reciente o la idea dejó de estar propuesta", () => {
    expect(pasoDelAjuste({ id: "b", estado: "esperando_revision" }, "a")).toBeNull();
    expect(pasoDelAjuste(undefined, "a")).toBeNull();
    expect(pasoDelAjuste({ id: "a", estado: "rechazada" }, "a")).toBeNull();
  });
});

describe("limpiarOpciones", () => {
  it("recorta, descarta las vacías, las repetidas y las que no caben, y deja a lo sumo MAX_OPCIONES", () => {
    const opciones = limpiarOpciones([
      { etiqueta: "  Usar la versión 1 ", mensaje: " Usa la versión 1 del objetivo general " },
      { etiqueta: "usar la versión 1", mensaje: "Otra vez" },
      { etiqueta: "", mensaje: "Sin botón" },
      { etiqueta: "Muy largo ".repeat(10), mensaje: "No cabe en un botón" },
      { etiqueta: "Mensaje enorme", mensaje: "x".repeat(MAX_TEXTO_MENSAJE + 1) },
      { etiqueta: "Usar la versión 2", mensaje: "Usa la versión 2" },
      { etiqueta: "Usar la versión 3", mensaje: "Usa la versión 3" },
      { etiqueta: "Usar la versión 4", mensaje: "Usa la versión 4" },
    ]);
    expect(opciones).toHaveLength(MAX_OPCIONES);
    expect(opciones[0]).toEqual({ etiqueta: "Usar la versión 1", mensaje: "Usa la versión 1 del objetivo general" });
    expect(opciones.map((o) => o.etiqueta)).toEqual(["Usar la versión 1", "Usar la versión 2", "Usar la versión 3"]);
  });

  it("es vacía sin opciones", () => {
    expect(limpiarOpciones(null)).toEqual([]);
  });
});

describe("notaDeEdicion", () => {
  const edicion = [
    { campo: "problema", indice: null, antes: "a", despues: "b" },
    { campo: "causas", indice: 2, antes: "a", despues: "b" },
  ];

  it("cuenta qué cambió Hugo en la ficha y si el equipo lo deshizo", () => {
    expect(notaDeEdicion({ ...mensaje("hugo", "Listo."), edicion })).toBe("(Hugo cambió en la ficha: Problema central y Causa 2.)");
    expect(notaDeEdicion({ ...mensaje("hugo", "Listo."), edicion, deshecha: { en: "2026-12-10T17:05:00Z", por: "u" } })).toContain(
      "El equipo deshizo ese cambio",
    );
  });

  it("es null en un mensaje sin edición", () => {
    expect(notaDeEdicion(mensaje("hugo", "Del DANE."))).toBeNull();
  });

  it("queda en la historia de las versiones anteriores", () => {
    const texto = textoHistoria([version({ id: "a", conversacion: [{ ...mensaje("hugo", "Listo."), edicion }] })]);
    expect(texto).toContain("(Hugo cambió en la ficha: Problema central y Causa 2.)");
  });
});
