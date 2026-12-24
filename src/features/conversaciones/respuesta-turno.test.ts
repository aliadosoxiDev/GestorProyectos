import { describe, expect, it } from "vitest";
import { contestoYSugirio, LARGO_MINIMO_RESPUESTA, respuestaDelTurno } from "./respuesta-turno";

const LARGA = `Confirmo el cambio a OXI-R. ${"El Anexo 1 admite la dotación con su componente de apropiación. ".repeat(6)}`.trim();

describe("respuesta del turno", () => {
  it("descarta el anuncio corto antes de una herramienta", () => {
    const turno = respuestaDelTurno();
    turno.escribir("Voy a buscar en el manual.");
    expect(turno.herramienta()).toBe("");
    turno.escribir("Encontré que sí aplica.");
    expect(turno.texto()).toBe("Encontré que sí aplica.");
  });

  it("conserva la respuesta larga aunque después llame a una herramienta", () => {
    expect(LARGA.length).toBeGreaterThanOrEqual(LARGO_MINIMO_RESPUESTA);
    const turno = respuestaDelTurno();
    turno.escribir(LARGA.slice(0, 50));
    turno.escribir(LARGA.slice(50));
    expect(turno.herramienta()).toBe(LARGA);
    turno.escribir("Un detalle del chequeo de pendientes.");
    expect(turno.texto()).toBe(`${LARGA}\n\nUn detalle del chequeo de pendientes.`);
  });

  it("si vuelve a escribir la respuesta, queda solo la última", () => {
    const primera =
      "Cómo está hoy el presupuesto. Es un proyecto de dotación (OXI-R, línea Educación pública) con dos componentes: Dotación TIC (8 ítems: portátiles y terminales de acceso para estudiantes, 2.300 unidades por ítem, más un carro de carga sin precio) y Formación docente (5 talleres a $3.000.000 = $15.000.000). Cada ítem TIC trae un precio distinto tomado del expediente (Cotización.pdf, fila 3), todos con cantidades de Estudio de necesidades.pdf, pág. 4. Sumando lo que ya tiene cifra, la partida arranca en ~$47.709 millones.";
    const segunda =
      "Te dejo el resumen, sin tocar nada.\n\n**Cómo está hoy el presupuesto.** Es un proyecto de dotación (OXI-R, línea Educación pública) con dos componentes: **Dotación TIC**, con 8 ítems (portátiles y terminales de acceso para estudiantes, 2.300 unidades por ítem, más un carro de carga sin precio), y **Formación docente** (5 talleres a $3.000.000 = $15.000.000). Cada ítem TIC toma su precio del expediente (Cotización.pdf, fila 3) y sus cantidades de Estudio de necesidades.pdf, pág. 4. Sumando lo que ya tiene cifra, la partida arranca en unos $47.709 millones.";
    for (const llamar of ["acompanar", "herramienta"] as const) {
      const turno = respuestaDelTurno();
      turno.escribir(primera);
      turno[llamar]();
      turno.escribir(segunda);
      expect(turno.texto()).toBe(segunda);
    }
  });

  it("dos textos largos sobre lo mismo que no se repiten quedan los dos", () => {
    const otra = `Del cronograma falta la fecha de cierre. ${"La interventoría termina antes que la entrega de la dotación y hay que extenderla. ".repeat(4)}`.trim();
    const turno = respuestaDelTurno();
    turno.escribir(LARGA);
    turno.herramienta();
    turno.escribir(otra);
    expect(turno.texto()).toBe(`${LARGA}\n\n${otra}`);
  });

  it("al sugerir botones conserva una respuesta corta y separa lo que sigue", () => {
    const turno = respuestaDelTurno();
    turno.escribir("Sí, aplica.");
    turno.acompanar();
    expect(turno.texto()).toBe("Sí, aplica.");
    turno.escribir("Dime por dónde seguimos.");
    expect(turno.texto()).toBe("Sí, aplica.\n\nDime por dónde seguimos.");
  });

  it("varias herramientas seguidas no borran lo guardado", () => {
    const turno = respuestaDelTurno();
    turno.escribir(LARGA);
    turno.herramienta();
    turno.herramienta();
    expect(turno.texto()).toBe(LARGA);
  });

  it("limpia el cierre interno antes de comparar: no borra la respuesta que ese cierre repite", () => {
    const turno = respuestaDelTurno((t) => t.split("CIERRE")[0]);
    turno.escribir(LARGA);
    turno.herramienta();
    turno.escribir(`Lanzo la nueva versión.CIERRE ${LARGA}`);
    expect(turno.texto()).toBe(`${LARGA}\n\nLanzo la nueva versión.`);
  });
});

describe("contestoYSugirio", () => {
  const paso = (text: string, nombres: string[], resultados = nombres.length) => ({
    text,
    toolCalls: nombres.map((toolName) => ({ toolName })),
    toolResults: Array.from({ length: resultados }, () => ({})),
  });

  it("cierra el turno si contestó y dejó los botones en el mismo paso", () => {
    expect(contestoYSugirio(paso("Cambié el nombre.", ["sugerirRespuestas"]))).toBe(true);
    expect(contestoYSugirio(paso("Encontré dos datos.", ["anotarHallazgos", "sugerirRespuestas"]))).toBe(true);
  });

  it("sigue si falta la respuesta, si queda trabajo o si la llamada falló", () => {
    expect(contestoYSugirio(undefined)).toBe(false);
    expect(contestoYSugirio(paso(" ", ["sugerirRespuestas"]))).toBe(false);
    expect(contestoYSugirio(paso("Voy a cambiarlo.", ["editarFicha", "sugerirRespuestas"]))).toBe(false);
    expect(contestoYSugirio(paso("Anoto el dato.", ["anotarHallazgos"]))).toBe(false);
    expect(contestoYSugirio(paso("Cambié el nombre.", ["sugerirRespuestas"], 0))).toBe(false);
  });
});
