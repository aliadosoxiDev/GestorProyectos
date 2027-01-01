/** Archivos de verdad para el expediente inventado: el gestor los lee con su propio extractor. */
import JSZip from "jszip";
import { utils, write } from "xlsx";

export type Celda = string | number | null;
export type ArchivoCaso =
  | { nombre: `${string}.docx`; parrafos: (string | string[][])[] }
  | { nombre: `${string}.xlsx`; hojas: Record<string, Celda[][]> };

const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const xml = (t: string) => t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const parrafo = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${xml(t)}</w:t></w:r></w:p>`;
const tabla = (filas: string[][]) =>
  `<w:tbl>${filas.map((f) => `<w:tr>${f.map((c) => `<w:tc>${parrafo(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;

async function docx(parrafos: (string | string[][])[]): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MIME_DOCX}.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  const cuerpo = parrafos.map((p) => (typeof p === "string" ? parrafo(p) : tabla(p))).join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

function xlsx(hojas: Record<string, Celda[][]>): Uint8Array {
  const libro = utils.book_new();
  for (const [nombre, filas] of Object.entries(hojas)) utils.book_append_sheet(libro, utils.aoa_to_sheet(filas), nombre);
  return new Uint8Array(write(libro, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

export async function bytesDe(archivo: ArchivoCaso): Promise<{ bytes: Uint8Array; mimeType: string }> {
  return "hojas" in archivo
    ? { bytes: xlsx(archivo.hojas), mimeType: MIME_XLSX }
    : { bytes: await docx(archivo.parrafos), mimeType: MIME_DOCX };
}
