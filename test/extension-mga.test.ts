/**
 * La extensión que llena la MGA Web (`extension/`). Aquí se prueba lo que no
 * necesita la página: leer el archivo del Gestor y comparar costos. Un error en
 * esto pondría una cifra equivocada en un proyecto real.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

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

describe("límites de la extensión", () => {
  const codigo = readdirSync(EXTENSION).filter((f) => f.endsWith(".js"));

  it("no pide permisos y solo corre en la MGA de capacitación", () => {
    const manifest = JSON.parse(leer("manifest.json"));
    expect(manifest.permissions).toBeUndefined();
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts[0].matches).toEqual(["https://mga-temp.dnp.gov.co/*"]);
    expect([...manifest.content_scripts[0].js].sort()).toEqual([...codigo].sort());
  });

  it.each(codigo)("%s no guarda, no presenta, no lee contraseñas ni llama a otros servicios", (nombre) => {
    expect(leer(nombre)).not.toMatch(/btnSave|boton\("(Guardar|Presentar|Borrar|Continuar)|password|document\.cookie|fetch\(|XMLHttpRequest/i);
  });
});
