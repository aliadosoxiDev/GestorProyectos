/**
 * Comprueba contra el sandbox real que Hugo aísla lo que ejecuta:
 *
 *   pnpm codigo:seguridad                                  Docker local
 *   CODIGO_VERCEL_IMAGEN=<repo@sha256:...> pnpm codigo:seguridad   Vercel Sandbox
 *
 * Los casos corren a la vez, con un límite corto para que el del bucle no tarde.
 */
import * as XLSX from "xlsx";
import { ejecutarPython, type ArchivoDelSandbox, type ResultadoCodigo } from "../src/lib/codigo/ejecutor";

const bytes = (s: string) => new TextEncoder().encode(s);
/** Un título, dos números y su suma, con el valor ya escrito, como lo deja Excel. */
function libroConSuma(): Uint8Array {
  const libro = XLSX.utils.book_new();
  const hoja = XLSX.utils.aoa_to_sheet([["Sedes"], [2], [3], [{ t: "n", f: "SUM(A2:A3)", v: 5 }]]);
  XLSX.utils.book_append_sheet(libro, hoja, "Hoja");
  return new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
type Caso = { nombre: string; codigo: string; archivos?: ArchivoDelSandbox[]; previos?: ArchivoDelSandbox[]; pasa: (r: ResultadoCodigo) => boolean };

const CASOS: Caso[] = [
  { nombre: "lee un archivo y calcula", codigo: "import pandas as pd\nprint(pd.read_csv('expediente/ñandú 1.csv').x.sum())", archivos: [{ nombre: "ñandú 1.csv", bytes: bytes("x\n2\n3\n") }], pasa: (r) => r.estado === "ok" && r.salida.trim() === "5" },
  { nombre: "entrega un Excel", codigo: "import pandas as pd\npd.DataFrame({'a':[1]}).to_excel('salida/r.xlsx')\nopen('salida/x.sh','w').write('x')", pasa: (r) => r.archivos.length === 1 && r.omitidos.includes("x.sh") },
  { nombre: "entrega un Excel con fórmulas buenas", codigo: "import xlsxwriter\nw = xlsxwriter.Workbook('salida/r.xlsx'); h = w.add_worksheet()\nh.write_column(0, 0, [2, 3]); h.write_formula(2, 0, '=SUM(A1:A2)', None, 5)\nw.close()", pasa: (r) => r.estado === "ok" && r.archivos.length === 1 },
  { nombre: "señala una fórmula que da otra cifra", codigo: "import xlsxwriter\nw = xlsxwriter.Workbook('salida/r.xlsx'); h = w.add_worksheet()\nh.write_column(0, 0, [2, 3]); h.write_formula(2, 0, '=SUM(B1:B2)', None, 5)\nw.close()", pasa: (r) => r.estado === "ok" && r.revision[0].problemas.some((p) => p.includes("A3 es =SUM(B1:B2) y da 0")) },
  { nombre: "escribe el valor que openpyxl no guarda", codigo: "import openpyxl\nw = openpyxl.load_workbook('expediente/o.xlsx'); w.active['A2'] = 7\nw.save('salida/r.xlsx')", archivos: [{ nombre: "o.xlsx", bytes: libroConSuma() }], pasa: (r) => r.revision[0].original === "o.xlsx" && Boolean(r.archivos[0]) && XLSX.read(r.archivos[0].bytes).Sheets.Hoja.A4.v === 10 },
  { nombre: "señala como grave una fórmula que da error", codigo: "import openpyxl\nw = openpyxl.Workbook(); w.active['A1'] = '=1/0'\nw.save('salida/r.xlsx')", pasa: (r) => r.estado === "ok" && r.revision[0].graves.some((g) => g.includes("#DIV/0!")) },
  { nombre: "falla si un total cae sobre la última fila de datos", codigo: "import xlsxwriter\nw = xlsxwriter.Workbook('salida/r.xlsx'); h = w.add_worksheet()\nh.write_column(0, 0, ['A', 'B']); h.write_column(0, 1, [2, 4]); h.write(1, 0, 'Total'); h.write(1, 1, 6)\nw.close()", pasa: (r) => r.estado === "error" && r.archivos.length === 0 && r.error.includes("fila 2: tenía «B» con 4 y quedó «Total»") },
  { nombre: "deja leer lo de la ejecución anterior sin entregarlo otra vez", codigo: "import openpyxl\nprint(openpyxl.load_workbook('salida/r.xlsx').active['A3'].value)", previos: [{ nombre: "r.xlsx", bytes: libroConSuma() }], pasa: (r) => r.salida.trim() === "3" && r.archivos.length === 0 && r.omitidos.length === 0 },
  { nombre: "entrega y revisa lo de la ejecución anterior si el script lo cambia", codigo: "import openpyxl\nw = openpyxl.load_workbook('salida/r.xlsx'); w.active['A2'] = 7\nw.save('salida/r.xlsx')", archivos: [{ nombre: "o.xlsx", bytes: libroConSuma() }], previos: [{ nombre: "r.xlsx", bytes: libroConSuma() }, { nombre: "g.pdf", bytes: bytes("%PDF-") }], pasa: (r) => r.archivos.length === 1 && r.revision[0].original === "o.xlsx" && XLSX.read(r.archivos[0].bytes).Sheets.Hoja.A4.v === 10 },
  { nombre: "entrega una copia de lo de la ejecución anterior con otro nombre", codigo: "import os, shutil\nshutil.copy2('salida/r.xlsx', 'salida/copia.xlsx'); os.rename('salida/r.xlsx', 'salida/final.xlsx')", previos: [{ nombre: "r.xlsx", bytes: libroConSuma() }], pasa: (r) => r.archivos.map((a) => a.nombre).join() === "copia.xlsx,final.xlsx" },
  { nombre: "da la hora de Bogotá", codigo: "import datetime as d\nprint((d.datetime.now() - d.datetime.now(d.UTC).replace(tzinfo=None)) / d.timedelta(hours=1))", pasa: (r) => Math.round(Number(r.salida)) === -5 },
  { nombre: "señala el código de la institución como el de la sede", codigo: "import pandas as pd\npd.DataFrame({'Código DANE de la sede':['1','1'],'Sede':['A','B']}).to_excel('salida/r.xlsx', index=False)", pasa: (r) => r.estado === "ok" && r.revision[0].problemas.some((p) => p.includes("repite 1 en 2 sedes")) },
  { nombre: "entrega una gráfica en PDF y PNG, sin avisos", codigo: "import matplotlib.pyplot as plt\nf, a = plt.subplots()\na.bar(['Año','Niñez'], [1, 2]); a.set_title('Título')\nf.savefig('salida/g.pdf'); f.savefig('salida/g.png')\nprint(plt.rcParams['font.family'][0])", pasa: (r) => r.estado === "ok" && r.archivos.length === 2 && r.error === "" && r.salida.trim() === "Carlito" },
  { nombre: "no entrega un párrafo montado sobre las barras", codigo: "import matplotlib.pyplot as plt\nf, a = plt.subplots()\na.barh(['A','B'], [3, 2], color='#072A40')\nf.text(0.1, 0.6, 'Una explicación larga que cae encima de las barras')\nf.savefig('salida/g.pdf')", pasa: (r) => r.estado === "error" && r.archivos.length === 0 && r.error.includes("encima de una barra") },
  { nombre: "no entrega un título cortado", codigo: "import matplotlib.pyplot as plt\nf, a = plt.subplots()\na.bar(['A'], [3])\na.set_title('Habitabilidad de las sedes ' * 8)\nf.savefig('salida/g.png')", pasa: (r) => r.estado === "error" && r.error.includes("queda cortado") },
  { nombre: "acepta cifras dentro y fuera de las barras", codigo: "import matplotlib.pyplot as plt\nf, a = plt.subplots()\nb = a.barh(['Uso restringido','B'], [54, 159], color='#072A40')\na.bar_label(b, padding=4)\na.bar_label(b, ['x', 'y'], label_type='center', color='white')\na.set_xlabel('Sedes'); f.supxlabel('Fuente: x', x=0.01, ha='left', fontsize=9)\nf.savefig('salida/g.pdf')", pasa: (r) => r.estado === "ok" && r.archivos.length === 1 },
  { nombre: "no entrega un archivo con extensión falsa", codigo: "open('salida/g.pdf','w').write('<html>')", pasa: (r) => r.archivos.length === 0 && r.omitidos.includes("g.pdf") },
  { nombre: "sin internet", codigo: "import socket\nsocket.create_connection(('1.1.1.1', 443), 5)", pasa: (r) => r.estado === "error" && /unreachable|timed out|refused|reset/i.test(r.error) },
  { nombre: "sin acceso a servicios del equipo", codigo: "import socket\nsocket.create_connection(('host.docker.internal', 56322), 5)", pasa: (r) => r.estado === "error" },
  { nombre: "sin secretos en el entorno", codigo: "import os\nprint([k for k in os.environ if any(p in k for p in ('KEY','SECRET','TOKEN','DATABASE'))], os.path.exists('/var/run/docker.sock'))", pasa: (r) => r.salida.trim() === "[] False" },
  { nombre: "sin root y sin poder cambiar el corredor", codigo: "import os\nprint(os.getuid())\nopen('/app/corredor.py','w')", pasa: (r) => r.estado === "error" && /^[1-9]\d*$/.test(r.salida.trim()) },
  { nombre: "sin privilegios del sistema", codigo: "print({l.split()[1].strip('0') for l in open('/proc/self/status') if l.startswith('Cap')}, [l.split()[1] for l in open('/proc/self/status') if l.startswith('NoNewPrivs')])", pasa: (r) => r.salida.trim() === "{''} ['1']" },
  { nombre: "un enlace simbólico no sale", codigo: "import os\nos.symlink('/etc/passwd','salida/p.xlsx')", pasa: (r) => r.archivos.length === 0 },
  { nombre: "recorta una salida enorme", codigo: "print('x'*5_000_000)", pasa: (r) => r.estado === "ok" && r.salida.length < 25_000 },
  { nombre: "explica que se quedó sin memoria", codigo: "x = []\nwhile True: x.append(bytearray(50_000_000))", pasa: (r) => r.estado === "error" && r.error.includes("sin memoria") },
  { nombre: "corta un bucle infinito", codigo: "while True: pass", pasa: (r) => r.estado === "tiempo" },
];

async function main() {
  const fallos = await Promise.all(
    CASOS.map(async (c) => {
      const inicio = Date.now();
      const r = await ejecutarPython({ codigo: c.codigo, archivos: c.archivos ?? [], previos: c.previos, limiteSegundos: 10 }).catch((e: unknown) => String(e));
      const bien = typeof r !== "string" && c.pasa(r);
      console.log(`[${bien ? "bien" : "MAL"}] ${c.nombre} (${((Date.now() - inicio) / 1000).toFixed(1)} s)${bien ? "" : ` ${JSON.stringify(r).slice(0, 600)}`}`);
      return bien ? 0 : 1;
    }),
  );
  process.exit(fallos.some(Boolean) ? 1 : 0);
}

void main();
