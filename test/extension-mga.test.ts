/**
 * La extensión que llena la MGA Web (`extension/`). Aquí se prueba lo que no
 * necesita la página: leer el archivo del Gestor y comparar costos. Un error en
 * esto pondría una cifra equivocada en un proyecto real.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { CATALOGOS_INSUMOS, proyectoCosteable } from "@test/fixtures/costo-insumos";
import { armarCargue } from "@/features/cargue-mga/domain/cargue";

const EXTENSION = path.resolve(import.meta.dirname, "../extension");
const leer = (archivo: string) => readFileSync(path.join(EXTENSION, archivo), "utf8");

type Costo = { insumo: string; periodo: number; valor: number };
type Actividad = { nombre: string; total: number; costos: Costo[] };
type Archivo = {
  formato: number;
  proyecto: { nombre: string; version: string };
  capitulos: { cadenaDeValor: { productos: { numero: string; nombre: string; actividades: Actividad[] }[] } };
};
type Carga = {
  esMasNueva: (otra: unknown, esta: string) => boolean;
  centavosDeTexto: (texto: string) => number | null;
  nombreDeProducto: (texto: string) => string;
  leerArchivo: (texto: string) => { datos: Archivo | null; errores: string[] };
  diferenciasDeCostos: (costos: Costo[], leidos: { insumo: string; periodo: number; centavos: number }[]) => string[];
};

// Los archivos son scripts clásicos sin compilar, como los carga Chrome.
const contexto = vm.createContext({});
vm.runInContext(leer("archivo.js"), contexto);
const carga = vm.runInContext("CargaMga", contexto) as Carga;

const archivo = (): Archivo => ({
  formato: 1,
  proyecto: { nombre: "Dotación escolar", version: "3" },
  capitulos: {
    cadenaDeValor: {
      productos: [
        {
          numero: "1.1",
          nombre: "Sedes dotadas",
          actividades: [
            {
              nombre: "Adquirir mobiliario",
              total: 300.3,
              costos: [
                { insumo: "Materiales", periodo: 0, valor: 100.1 },
                { insumo: "Transporte", periodo: 1, valor: 200.2 },
              ],
            },
          ],
        },
      ],
    },
  },
});
const errores = (cambiar: (a: Archivo, actividad: Actividad) => void) => {
  const a = archivo();
  cambiar(a, a.capitulos.cadenaDeValor.productos[0].actividades[0]);
  const leido = carga.leerArchivo(JSON.stringify(a));
  if (leido.errores.length) expect(leido.datos).toBeNull();
  return leido.errores.join(" ");
};

describe("archivo que lee la extensión", () => {
  it("acepta un archivo que cuadra, también con centavos", () => {
    expect(errores(() => {})).toBe("");
  });

  it("el ejemplo se puede leer y trae lo que dice", () => {
    const { datos, errores: malos } = carga.leerArchivo(leer("ejemplos/biblioteca-inventada.json"));
    expect([...malos]).toEqual([]);
    const actividades = datos!.capitulos.cadenaDeValor.productos.flatMap((p) => p.actividades);
    expect(actividades).toHaveLength(5);
    expect(actividades.reduce((suma, a) => suma + a.total, 0)).toBeCloseTo(160166001.5, 2);
  });

  it.each<[string, (a: Archivo, actividad: Actividad) => void, RegExp]>([
    ["otro formato", (a) => (a.formato = 2), /formato 1/],
    ["sin versión", (a) => (a.proyecto.version = ""), /versión/],
    ["total que no cuadra por un centavo", (_, x) => (x.total = 300.31), /suman/],
    ["insumo repetido en el mismo periodo", (_, x) => x.costos.push({ insumo: "MATERIALES ", periodo: 0, valor: 0 }), /dos veces/],
    ["periodo fuera de la tabla", (_, x) => (x.costos[0].periodo = 31), /entre 0 y 30/],
    ["valor negativo", (_, x) => (x.costos[0].valor = -1), /sin valor/],
    ["más de dos decimales", (_, x) => (x.costos[0].valor = 100.123), /sin valor/],
    ["comillas en el nombre", (_, x) => (x.nombre = 'Adquirir "sillas"'), /comillas/],
    ["actividad repetida", (a, x) => a.capitulos.cadenaDeValor.productos[0].actividades.push({ ...x, nombre: "adquirir  mobiliario" }), /dos veces/],
  ])("rechaza el archivo entero: %s", (_, cambiar, frase) => {
    expect(errores(cambiar)).toMatch(frase);
  });

  it("acepta una cadena que Hugo todavía no puede llenar, si dice qué falta", () => {
    const pendiente = { ...archivo(), capitulos: { cadenaDeValor: null } };
    expect(carga.leerArchivo(JSON.stringify({ ...pendiente, faltan: ["El proyecto no tiene presupuesto."] })).errores).toHaveLength(0);
    for (const faltan of [undefined, [], [""]]) expect(carga.leerArchivo(JSON.stringify({ ...pendiente, faltan })).datos).toBeNull();
  });

  it("lee lo que arma Hugo", () => {
    const proyecto = { id: "p1", nombre: "Dotación escolar", departamento: "Risaralda", municipios: ["Apía"] };
    const { modelo, presupuesto, cronograma } = proyectoCosteable();
    const pendiente = armarCargue({ proyecto, modelo: null, presupuesto: null }, []);
    const completo = armarCargue({ proyecto, modelo: { modelo, version: 1 }, presupuesto: { presupuesto, cronograma, version: 1 } }, [{ codigo: "prueba", catalogos: CATALOGOS_INSUMOS }]);
    expect(completo.capitulos.cadenaDeValor).not.toBeNull();
    for (const deHugo of [pendiente, completo]) {
      const leido = carga.leerArchivo(JSON.stringify(deHugo));
      expect(leido.errores).toHaveLength(0);
      expect(leido.datos).toMatchObject(deHugo);
    }
  });

  it("rechaza datos para crear el proyecto que no se entienden", () => {
    const { nuevoProyecto } = armarCargue({ proyecto: { id: "p1", nombre: "Dotación escolar", departamento: "Chocó", municipios: [] }, modelo: null, presupuesto: null }, []).capitulos;
    const con = (cambios: object) => {
      const a = archivo();
      return carga.leerArchivo(JSON.stringify({ ...a, capitulos: { ...a.capitulos, nuevoProyecto: { ...nuevoProyecto, ...cambios } } })).errores;
    };
    expect(con({})).toHaveLength(0);
    for (const malo of [{ tipologia: "" }, { proceso: 3 }, { localizaciones: [{ departamento: "Chocó" }] }, { producto: { codigo: "22", nombre: "Sedes" } }, { faltan: null }]) {
      expect([...con(malo)]).toEqual(["Los datos para crear el proyecto no se pueden leer."]);
    }
  });

  it("rechaza lo que no es un archivo del Gestor", () => {
    for (const texto of ["", "[]", "null", "{}", '{"formato":1}']) expect(carga.leerArchivo(texto).datos).toBeNull();
  });
});

describe("lectura y comparación de costos", () => {
  it("lee los valores como los escribe la MGA", () => {
    expect(carga.centavosDeTexto("$ 1.234.567.890,00")).toBe(123_456_789_000);
    expect(carga.centavosDeTexto("$ 1.235,06")).toBe(123_506);
    expect(carga.centavosDeTexto(" ")).toBe(0);
    // Con punto decimal no se sabe si son miles: no se adivina.
    expect(carga.centavosDeTexto("1.5")).toBeNull();
  });

  it("dice lo que cambia, lo que falta y lo que sobra en la MGA", () => {
    const costos = [
      { insumo: "Materiales", periodo: 0, valor: 100 },
      { insumo: "Transporte", periodo: 0, valor: 50 },
    ];
    const igual = [
      { insumo: "MATERIALES", periodo: 0, centavos: 10_000 },
      { insumo: "Transporte", periodo: 0, centavos: 5_000 },
    ];
    expect(carga.diferenciasDeCostos(costos, igual)).toHaveLength(0);
    // El total es el mismo y aun así no es igual: el dinero está en otro insumo y periodo.
    const corrido = [
      { insumo: "Materiales", periodo: 1, centavos: 10_000 },
      { insumo: "Terrenos", periodo: 0, centavos: 5_000 },
    ];
    expect(carga.diferenciasDeCostos(costos, corrido)).toHaveLength(4);
  });

  it("reconoce el producto principal por su nombre", () => {
    expect(carga.nombreDeProducto("Sedes dotadas (Producto principal del proyecto)")).toBe("sedes dotadas");
  });
});

/**
 * La versión publicada y la huella de sus archivos. Chrome no actualiza sola una
 * extensión cargada desde una carpeta: la app avisa comparando versiones, así que un
 * cambio sin versión nueva no le llega a nadie. Si esta prueba falla, sube `version`
 * en `extension/manifest.json` y copia aquí las dos.
 */
const PUBLICADA = { version: "0.4.0", huella: "83ba949a35f2564b" };

describe("versión de la extensión", () => {
  it("todo cambio sube la versión", () => {
    const archivos = (readdirSync(EXTENSION, { recursive: true }) as string[])
      .map((a) => a.split(path.sep).join("/"))
      .filter((a) => /\.(js|html|css|json|png)$/.test(a) && !a.startsWith("ejemplos/"))
      .sort();
    const suma = createHash("sha256");
    for (const a of archivos) suma.update(a).update(readFileSync(path.join(EXTENSION, a)));
    expect({ version: JSON.parse(leer("manifest.json")).version, huella: suma.digest("hex").slice(0, 16) }).toEqual(PUBLICADA);
  });

  it("solo avisa si la otra es más nueva", () => {
    expect(carga.esMasNueva("0.10.0", "0.9.1")).toBe(true);
    for (const otra of ["0.9.1", "0.9", "0.8.9", undefined, "", "nueva"]) expect(carga.esMasNueva(otra, "0.9.1")).toBe(false);
  });
});

describe("límites de la extensión", () => {
  const codigo = readdirSync(EXTENSION).filter((f) => f.endsWith(".js"));

  const manifest = JSON.parse(leer("manifest.json"));
  const enLaMga: string[] = manifest.content_scripts.flatMap((c: { js: string[] }) => c.js);

  it("solo escribe en la MGA de capacitación y solo lee de Hugo", () => {
    expect(manifest.permissions).toEqual(["sidePanel", "storage"]);
    expect(manifest.host_permissions).toEqual(["https://mga-temp.dnp.gov.co/*", "https://hugo.aliadosoxi.com/*", "http://localhost/*"]);
    expect(manifest.content_scripts.map((c: { matches: string[] }) => c.matches)).toEqual([["https://mga-temp.dnp.gov.co/*"], ["https://mga-temp.dnp.gov.co/project/CreateNewProject*"]]);
  });

  it("junto al código de la MGA solo corre lo que pulsa un enlace", () => {
    expect(manifest.content_scripts.map((c: { world?: string }) => c.world)).toEqual([undefined, "MAIN"]);
    expect(manifest.content_scripts[1].js).toEqual(["mundo.js"]);
    expect(leer("mundo.js").replace(/\/\*[\s\S]*?\*\//, "").trim()).toBe('document.addEventListener("hugo-pulsar", (evento) => evento.target.click());');
  });

  it("todo archivo que nombra existe", () => {
    const enPanel = [...leer("lateral.html").matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    const nombrados = [...enLaMga, manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values<string>(manifest.icons), ...enPanel];
    expect(nombrados.filter((n) => !existsSync(path.join(EXTENSION, n)))).toEqual([]);
    expect(codigo.filter((c) => !nombrados.includes(c))).toEqual([]);
  });

  it.each(codigo)("%s no guarda, no presenta ni lee contraseñas o cookies", (nombre) => {
    expect(leer(nombre)).not.toMatch(/btnSave|boton\("(Guardar|Presentar|Borrar|Continuar)|password|\.cookie|XMLHttpRequest|innerHTML/i);
  });

  it("al crear un proyecto nunca usa el Cancelar de la pantalla, que lo descarta", () => {
    expect(leer("nuevo.js")).not.toMatch(/btnCancelSaveProject|boton\("(Aceptar|Cancelar)"\)/);
  });

  it("lo que corre dentro de la MGA no llama a ningún servicio", () => {
    for (const nombre of enLaMga) expect(leer(nombre)).not.toMatch(/fetch\(/);
    // El panel solo pide, nunca manda datos.
    expect(leer("lateral.js").match(/fetch\(/g)).toHaveLength(1);
    expect(leer("lateral.js")).not.toMatch(/method:/);
  });

  it("los textos del panel no usan raya, semirraya, interpunto ni punto y coma", () => {
    const texto = leer("lateral.html").replace(/<[^>]+>/g, " ");
    expect(texto).not.toMatch(/[—–·;]/);
  });
});
