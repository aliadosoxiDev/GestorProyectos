import { describe, expect, it } from "vitest";
import type { MensajeHilo, MensajeIdea } from "@/db/schema";
import { conOpcionIdear, daPorAprobada, limpiarOpciones, MAX_OPCIONES, pideAprobar, pideConfirmar, MAX_TEXTO_MENSAJE } from "@/features/conversaciones/conversacion";
import { cadenaDeVersiones, MAX_MENSAJES_HILO, mensajesParaHugo, notaDeEdicion, pasoDelAjuste, respuestaGuardada, textoConversacionPrevia, textoHistoria, type VersionEnCadena } from "./conversacion";

const version = (valores: Partial<VersionEnCadena> & Pick<VersionEnCadena, "id">): VersionEnCadena => ({
  basadaEn: null,
  estado: "rechazada",
  origen: "equipo",
  ajustadaDesdeHilo: false,
  indicaciones: null,
  comentarioRevision: null,
  nombre: null,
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

  it("cuenta lo pedido en cada versión y cómo terminó", () => {
    const texto = textoHistoria([
      version({
        id: "a",
        nombre: "Dotación de sedes rurales",
        indicaciones: "Enfocarse en la zona rural",
        comentarioRevision: "Localizar el proyecto en Planadas",
        ajustadaDesdeHilo: true,
      }),
      version({ id: "b", basadaEn: "a", estado: "rechazada", comentarioRevision: "Bajar el alcance" }),
      version({ id: "c", basadaEn: "b", estado: "aprobada" }),
    ]);

    expect(texto).toContain("Versión 1: «Dotación de sedes rurales»");
    expect(texto).toContain("Pedido con que se ideó: Enfocarse en la zona rural");
    expect(texto).toContain("Hugo lanzó la versión siguiente desde un chat con un ajuste.");
    // El ajuste lanzado desde un hilo no se repite como revisión.
    expect(texto).not.toContain("El equipo pidió ajustes: Localizar");
    expect(texto).toContain("Versión 2\nEl equipo pidió ajustes: Bajar el alcance");
    expect(texto).toContain("Versión 3\nEl equipo la aprobó.");
  });
});

describe("mensajesParaHugo", () => {
  const enHilo = (m: MensajeIdea, ideacionId = "actual"): MensajeHilo => ({ ...m, hiloId: "h", ideacionId });

  it("marca los mensajes de una versión anterior con su nombre", () => {
    const nombres = new Map([["vieja", "Dotación de sedes"]]);
    const mensajes = mensajesParaHugo(
      [enHilo(mensaje("equipo", "¿De dónde sale la población?"), "vieja"), enHilo(mensaje("equipo", "¿Y ahora?"))],
      "actual",
      nombres,
    );
    expect(mensajes).toEqual([
      { de: "equipo", texto: "[Sobre una versión anterior de la idea, «Dotación de sedes»] ¿De dónde sale la población?" },
      { de: "equipo", texto: "¿Y ahora?" },
    ]);
  });

  it("marca lo que se habló antes de que hubiera una idea", () => {
    const antes: MensajeHilo = { ...mensaje("equipo", "¿Qué trae el expediente?"), hiloId: "h", ideacionId: null };
    expect(mensajesParaHugo([antes], "actual", new Map())[0].texto).toBe("[Antes de que hubiera una idea] ¿Qué trae el expediente?");
    expect(mensajesParaHugo([antes], null, new Map())[0].texto).toBe("¿Qué trae el expediente?");
  });

  it("le recuerda qué cambió en la ficha y qué ajuste lanzó", () => {
    const edicion = [{ campo: "problema", indice: null, antes: "a", despues: "b" }];
    const [editado, ajuste] = mensajesParaHugo(
      [enHilo({ ...mensaje("hugo", "Listo."), edicion }), enHilo(mensaje("hugo", "Preparo otra versión.", "Localizar en Planadas"))],
      "actual",
      new Map(),
    );
    expect(editado.texto).toBe("Listo.\n\n(Hugo cambió en la ficha: Problema central.)");
    expect(ajuste.texto).toContain("(Lanzaste otra versión de la idea con este ajuste: Localizar en Planadas)");
  });

  it("no recorta los mensajes: un correo pegado llega entero", () => {
    const correo = `${"x".repeat(MAX_TEXTO_MENSAJE - 3)}fin`;
    expect(mensajesParaHugo([enHilo(mensaje("equipo", correo))], "actual", new Map())[0].texto).toBe(correo);
  });

  it("se queda con los mensajes más recientes", () => {
    const muchos = Array.from({ length: MAX_MENSAJES_HILO + 5 }, (_, n) => enHilo(mensaje("equipo", `m${n}`)));
    const mensajes = mensajesParaHugo(muchos, "actual", new Map());
    expect(mensajes).toHaveLength(MAX_MENSAJES_HILO);
    expect(mensajes[0].texto).toBe("m5");
  });
});

describe("textoConversacionPrevia", () => {
  it("es vacío si el equipo no ha escrito", () => {
    expect(textoConversacionPrevia([])).toBe("");
  });

  it("lleva entero lo del equipo, avisa lo que recorta de Hugo y omite los errores", () => {
    const pedido = "Excluye las sedes de la donación. ".repeat(80).trim();
    const texto = textoConversacionPrevia([
      mensaje("equipo", pedido),
      { ...mensaje("hugo", "No pude responder."), error: true },
      mensaje("hugo", "y".repeat(5000)),
    ]);
    expect(texto).toContain(`Equipo: ${pedido}`);
    expect(texto).toContain("[el sistema recortó el resto de esta respuesta]");
    expect(texto).not.toContain("No pude responder.");
  });
});

describe("respuestaGuardada", () => {
  const contesta = (pregunta: MensajeIdea, texto: string): MensajeIdea => ({ ...mensaje("hugo", texto), respondeA: pregunta.id });

  it("devuelve la respuesta de Hugo a ese mensaje", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    const respuesta = contesta(pregunta, "Del DANE.");
    expect(respuestaGuardada([pregunta, respuesta], pregunta.id)).toBe(respuesta);
  });

  it("es null si Hugo todavía no contesta o el mensaje no está", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    expect(respuestaGuardada([pregunta], pregunta.id)).toBeNull();
    expect(respuestaGuardada([pregunta, contesta(pregunta, "Del DANE.")], "otro")).toBeNull();
  });

  it("no cuenta un aviso de error como respuesta", () => {
    const pregunta = mensaje("equipo", "¿De dónde sale la población?");
    const aviso = { ...contesta(pregunta, "No me llegó tu mensaje."), error: true };
    expect(respuestaGuardada([pregunta, aviso], pregunta.id)).toBeNull();
  });

  it("no toma la respuesta a un mensaje anterior", () => {
    const viejo = mensaje("equipo", "¿De dónde sale la población?");
    const nuevo = mensaje("equipo", "¿Y el costo?");
    expect(respuestaGuardada([viejo, contesta(viejo, "Del DANE."), nuevo], nuevo.id)).toBeNull();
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

  it("conserva la acción de idear", () => {
    const opcion = { etiqueta: "Idear con el filtro", mensaje: "Excluir las sedes donadas", accion: "idear" as const };
    expect(limpiarOpciones([opcion])).toEqual([opcion]);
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
});

describe("opciones que lanzan algo", () => {
  it("agrega el botón de idear si Hugo dice que lo pulsen y no lo dejó", () => {
    expect(conOpcionIdear("Puedes pulsar **Idear** con ese texto.", [])).toMatchObject([{ accion: "idear" }]);
    const propia = [{ etiqueta: "Idear ya", mensaje: "Con el filtro", accion: "idear" as const }];
    expect(conOpcionIdear("Pulsa Idear.", propia)).toBe(propia);
    expect(conOpcionIdear("Todavía falta el cuadro.", [])).toEqual([]);
  });

  it("reconoce una opción de aprobar, que Hugo no puede hacer", () => {
    expect(pideAprobar({ etiqueta: "Aprobar y pasar a Estructuración", mensaje: "Aprobamos la idea" })).toBe(true);
    expect(pideAprobar({ etiqueta: "Quitar la salvedad", mensaje: "Quita la salvedad" })).toBe(false);
  });

  it("reconoce las que confirman lo que ya está en una tarjeta", () => {
    const pide = (etiqueta: string) => pideConfirmar({ etiqueta, mensaje: "Hazlo" });
    expect(["Confirmar e idear", "Confirmo, solo Quinchía", "Sí, confirmar", "Idear"].map(pide)).toEqual([true, true, true, true]);
    expect(["Incluir 12 municipios", "Ajustar alcance", "Revisar la cifra confirmada"].map(pide)).toEqual([false, false, false]);
  });

  it("reconoce una opción que da la idea por aprobada", () => {
    const da = (mensaje: string) => daPorAprobada({ etiqueta: "Pasar a Estructuración", mensaje });
    expect(da("La idea está aprobada y sin observaciones graves: ¿qué sigue para pasar a Estructuración?")).toBe(true);
    expect(da("Ya aprobamos la idea, arma el presupuesto")).toBe(true);
    expect(da("Con la idea aprobada, dime qué sigue")).toBe(true);
    expect(da("¿Qué falta para aprobar la idea?")).toBe(false);
    expect(da("La idea no está aprobada, dime qué falta")).toBe(false);
    expect(da("Dime qué sigue cuando la idea esté aprobada")).toBe(false);
  });
});
