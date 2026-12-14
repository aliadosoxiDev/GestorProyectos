import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as XLSX from "xlsx";

// La descarga y la lectura de los libros grandes se hacen fuera de los turnos de IA.
const meses = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const series = ["IPC", "ICOCIV", "ICOCED"] as const;
type Serie = typeof series[number];
const normalizar = (v: unknown) => String(v ?? "").trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");

function leer(serie: Serie, datos: Buffer, corte: string) {
  const hoja = serie === "IPC" ? "IndicesIPC" : "Anexo 1";
  const nombres = XLSX.read(datos, { bookSheets: true }).SheetNames.filter((n) => n.trim().replace(/\.$/, "") === hoja);
  if (nombres.length !== 1) throw new Error(`Falta una hoja única ${hoja} en ${serie}`);
  const libro = XLSX.read(datos, { sheets: nombres });
  const filas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombres[0]], { header: 1, defval: null });
  const valores: Record<string, number> = {};
  function agregar(anio: number, mes: number, valor: unknown) {
    const fecha = `${anio}-${String(mes).padStart(2, "0")}`;
    if (fecha > corte && valor == null) return;
    if (fecha > corte || !Number.isInteger(anio) || anio < 1950 || mes < 1 || mes > 12 ||
      typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0 || Object.hasOwn(valores, fecha)) {
      throw new Error(`Valor ausente, repetido o inválido en ${serie} para ${fecha}`);
    }
    valores[fecha] = valor;
  }
  if (serie === "IPC") {
    const i = filas.findIndex((f) => normalizar(f[0]) === "mes" && Number(f[1]) >= 1950);
    if (i < 0) throw new Error("Falta la fila de años del IPC");
    for (const [col, anio] of filas[i].entries()) {
      if (!col || anio == null) continue;
      for (let mes = 1; mes <= 12; mes++) {
        const fila = filas[i + mes];
        if (normalizar(fila?.[0]) !== meses[mes - 1]) throw new Error("Mes inesperado en IPC");
        agregar(Number(anio), mes, fila[col]);
      }
    }
  } else {
    const i = filas.findIndex((f) => normalizar(f[0]) === "ano" && normalizar(f[1]) === "mes");
    const indice = serie === "ICOCED" ? "numero indice" : "indice";
    if (i < 0 || !filas.slice(i, i + 5).some((f) => normalizar(f[2]) === indice) ||
        (serie === "ICOCED" && normalizar(filas[i][2]) !== "total")) throw new Error(`Cambió la columna total de ${serie}`);
    let anio = 0;
    for (const fila of filas.slice(i + 1)) {
      if (/^(nota|fuente)/.test(normalizar(fila[0]))) break;
      const mes = meses.indexOf(normalizar(fila[1])) + 1;
      if (!mes) continue;
      if (fila[0] != null && normalizar(fila[0])) anio = Number(fila[0]);
      agregar(anio, mes, fila[2]);
    }
  }
  const periodos = Object.keys(valores);
  if (periodos.length < 12 || periodos.at(-1) !== corte) throw new Error(`Serie incompleta de ${serie}`);
  for (let i = 1; i < periodos.length; i++) {
    const [a, m] = periodos[i - 1].split("-").map(Number);
    if (new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7) !== periodos[i]) throw new Error(`Salto de periodo en ${serie}`);
  }
  return { hoja, valores };
}

async function actualizar() {
  const [ipc, construccion, carpeta] = process.argv.slice(2);
  const resultado: Record<string, unknown> = {};
  for (const serie of series) {
    const corte = serie === "IPC" ? ipc : construccion;
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(corte)) throw new Error("Indica el corte IPC y el corte de construcción en formato AAAA-MM");
    const mes = meses[Number(corte.slice(5)) - 1].slice(0, 3) + corte.slice(0, 4);
    const ruta = serie === "IPC" ? `${mes}/anex-IPC-Indices` : `anex-${serie}`;
    const url = `https://www.dane.gov.co/files/operaciones/${serie}/${ruta}-${mes}.xlsx`;
    let datos: Buffer;
    if (carpeta) datos = await readFile(join(carpeta, `${serie}-${mes}.xlsx`));
    else {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000), redirect: "error" });
      if (!res.ok) throw new Error(`${url} respondió HTTP ${res.status}`);
      datos = Buffer.from(await res.arrayBuffer());
    }
    const anexo = leer(serie, datos, corte);
    resultado[serie] = { corte, url, ...anexo };
    console.log(serie, corte, Object.keys(anexo.valores).length, "meses");
  }
  await writeFile("contenido/indices-dane.json", JSON.stringify(resultado, null, 2) + "\n");
}

void actualizar();
