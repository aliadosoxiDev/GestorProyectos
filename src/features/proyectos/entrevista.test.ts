import { afterEach, describe, expect, it, vi } from "vitest";
import { guardarBorrador, leerBorrador, type Borrador } from "./components/asistente/borrador";
import { DATOS_VACIOS, progresoFicha } from "./components/asistente/formulario";
import type { ValorLectura } from "./lectura-expediente";
import { parsePartialJson } from "ai";
import { aplicarCambios, mensajeDeHugo, nombreEnConversacion, respuestaDeSalida, salidaCortada, sugerenciasBreves, type SalidaHugo } from "./entrevista";

describe("entrevista de proyecto", () => {
  it("presenta una pregunta por turno aunque el modelo mezcle temas", () => {
    expect(mensajeDeHugo({ texto: "Revisé la ficha. ¿En qué etapa está? ¿Quién lo formuló?", opciones: ["Propio"] }))
      .toEqual({ autor: "hugo", texto: "Revisé la ficha. ¿En qué etapa está?", opciones: [] });
  });

  it("aplica la ubicación en orden, respeta los catálogos y distingue sugerencias", () => {
    const ficha: Record<string, ValorLectura> = {};
    const fuentes: Record<string, string> = {};
    aplicarCambios({ descripcion: "Falta agua potable. Se instalarán filtros.", cambios: [
      { campo: "municipios", valor: "Istmina, Medellín", sugerido: false },
      { campo: "nombre", valor: "Agua potable en Istmina", sugerido: true },
      { campo: "departamento", valor: "choco", sugerido: false },
      { campo: "fase", valor: "por definir", sugerido: true },
    ] }, () => String(ficha.departamento ?? ""), (campo, valor, fuente) => {
      ficha[campo] = valor;
      fuentes[campo] = fuente;
    });
    expect(ficha).toEqual({ descripcion: "Falta agua potable. Se instalarán filtros.", nombre: "Agua potable en Istmina", departamento: "Chocó", municipios: ["Istmina"] });
    expect(fuentes.nombre).toBe("Sugerencia de Hugo");
    expect(fuentes.municipios).toBe("Tu respuesta");
  });

  const salida: SalidaHugo = {
    texto: "Queda registrado que Aliados Oxi ideó el proyecto. ¿Revisamos la ficha?",
    opciones: ["Sí, revisemos"],
    origen: "propio",
    formuladoPor: "Aliados Oxi",
    descripcion: "Conectividad escolar en Risaralda.",
    cambios: [],
  };

  it("deja un cambio por campo", () => {
    const respuesta = respuestaDeSalida({ ...salida, cambios: [
      { campo: "nombre", valor: "Conectividad escolar en Risaralda", sugerido: false },
      { campo: "opcion", valor: "", sugerido: false },
      { campo: "nombre", valor: "Otro nombre", sugerido: false },
    ] });
    expect(respuesta.cambios).toEqual([{ campo: "nombre", valor: "Conectividad escolar en Risaralda", sugerido: false }]);
  });

  it("rescata la respuesta cuando el modelo repite cambios hasta el tope de tokens", async () => {
    const cambio = '{"campo":"nombre","valor":"Conectividad escolar en Risaralda","sugerido":false}';
    const cortado = `${JSON.stringify(salida).slice(0, -3)}[${Array(40).fill(cambio).join(",")},{"campo":"nombre","valor":"Conectiv`;
    const rescate = salidaCortada((await parsePartialJson(cortado)).value);
    expect(rescate).toMatchObject({ texto: salida.texto, origen: "propio" });
    expect(respuestaDeSalida(rescate!).cambios).toEqual([JSON.parse(cambio)]);
  });

  it("no rescata una salida cortada antes de terminar el texto o la descripción", async () => {
    const cortado = `${JSON.stringify(salida).slice(0, JSON.stringify(salida).indexOf('"descripcion"') + 30)}`;
    expect(salidaCortada((await parsePartialJson(cortado)).value)).toBeNull();
  });
});

describe("borrador local", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retoma fichas parciales por usuario, descarta datos corruptos y limpia al guardar", () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      setItem: almacen.set.bind(almacen), getItem: almacen.get.bind(almacen), removeItem: almacen.delete.bind(almacen),
    });
    const borrador: Borrador = {
      modo: "idea", datos: { ...DATOS_VACIOS, nombre: "Ag", estado: "ideacion" },
      archivos: [], otraEntidad: false, marcas: {}, mensajes: [{ autor: "usuario", texto: "Falta agua potable" }],
    };
    guardarBorrador("a", borrador);
    expect(leerBorrador("a")).toEqual(borrador);
    expect(leerBorrador("b")).toBeNull();
    guardarBorrador("a", null);
    expect(leerBorrador("a")).toBeNull();
    almacen.set("a", JSON.stringify({ ...borrador, datos: { ...borrador.datos, modalidad: "inválida" } }));
    expect(leerBorrador("a")).toBeNull();
  });

  it("al retomar quita los archivos vencidos, lo avisa y conserva la ficha", () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      setItem: almacen.set.bind(almacen), getItem: almacen.get.bind(almacen), removeItem: almacen.delete.bind(almacen),
    });
    const DIA = 24 * 60 * 60_000;
    const archivo = (dias?: number): Borrador["archivos"][number] => ({
      nombre: "a.pdf", mimeType: "application/pdf", tamanoBytes: 10, storagePath: "borradores/u/b/a.pdf",
      ...(dias === undefined ? {} : { subidoEn: Date.now() - dias * DIA }),
    });
    const borrador: Borrador = {
      modo: "expediente", datos: { ...DATOS_VACIOS, nombre: "Aula Viva", estado: "ideacion" },
      archivos: [archivo(9)], otraEntidad: false, marcas: {}, mensajes: [{ autor: "usuario", texto: "Hola" }],
    };
    guardarBorrador("a", borrador);
    const retomado = leerBorrador("a");
    expect(retomado?.archivos).toEqual([]);
    expect(retomado?.datos.nombre).toBe("Aula Viva");
    expect(retomado?.mensajes.at(-1)?.texto).toContain("Súbelos de nuevo");
    for (const vigentes of [[archivo(9), archivo(1)], [archivo()]]) {
      guardarBorrador("a", { ...borrador, archivos: vigentes });
      expect(leerBorrador("a")?.archivos).toEqual(vigentes);
    }
  });

  it("retoma en ideación un borrador que eligió una etapa más avanzada", () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      setItem: almacen.set.bind(almacen), getItem: almacen.get.bind(almacen), removeItem: almacen.delete.bind(almacen),
    });
    const borrador = {
      modo: "expediente", datos: { ...DATOS_VACIOS, nombre: "Aula Viva", estado: "en_formulacion" },
      archivos: [], otraEntidad: false, marcas: {}, mensajes: [],
    };
    almacen.set("a", JSON.stringify(borrador));
    expect(leerBorrador("a")?.datos.estado).toBe("ideacion");
  });
});

describe("ficha durante la conversación", () => {
  const idea = { ...DATOS_VACIOS, estado: "ideacion", origen: "propio", descripcion: "Deserción escolar" } as const;

  it("identifica el nombre pendiente y solo da por lista una ficha válida", () => {
    expect(progresoFicha(idea)).toEqual({ pendientes: ["nombre"], completados: 2, total: 3, lista: false });
    expect(progresoFicha({ ...idea, nombre: "A " }).lista).toBe(false);
    expect(progresoFicha({ ...idea, nombre: "Aula Viva" }).lista).toBe(true);
    expect(progresoFicha({ ...idea, nombre: "Aula Viva", bpin: "abc" }).pendientes).toEqual(["bpin"]);
  });

  it("incluye la tipología cuando la línea la requiere aunque falten otros datos", () => {
    const ficha = progresoFicha({ ...DATOS_VACIOS, estado: "expediente", lineaInversion: "educacion" });
    expect(ficha.pendientes).toContain("tipologia");
    expect(ficha.pendientes).toContain("entidad");
    expect(ficha.pendientes).not.toContain("descripcion");
  });

  it("recupera el último nombre citado por Hugo sin tomar otras citas", () => {
    expect(nombreEnConversacion([
      { autor: "hugo", texto: 'Una idea de nombre: "Aula Viva".' },
      { autor: "hugo", texto: "El nombre que acordamos fue «Aula Viva Pereira»." },
      { autor: "usuario", texto: 'El nombre "Pereira" es importante.' },
      { autor: "hugo", texto: '¿Qué significa "alternativa"?' },
    ])).toBe("Aula Viva Pereira");
  });

  it("descarta sugerencias extensas, repetidas o con caracteres de otros alfabetos", () => {
    expect(sugerenciasBreves([" Sí ", "Sí", "Calculo估算 que sí", "a".repeat(57), "Aún no lo sé"])).toEqual(["Sí", "Aún no lo sé"]);
  });
});
