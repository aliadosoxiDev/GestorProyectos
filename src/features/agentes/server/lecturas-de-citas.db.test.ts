import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { certificados, documentos, textosDocumento, versionesDocumento } from "@/db/schema";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { cotejarSoportes } from "../domain/soportes";
import { verificarCita } from "./cita-expediente";
import { lecturasDeCitas } from "./lecturas-de-citas";

const TEXTO = "[Página 1]\nCertificado de disponibilidad.\n[Página 2]\nEl predio tiene 4.250 metros cuadrados y es de propiedad del municipio.";

async function conTexto(proyectoId: string, nombre: string, texto = TEXTO, version = VERSION_EXTRACCION) {
  await crearDocumentoConVersion(proyectoId, nombre);
  const [doc] = await db.select({ id: documentos.id, versionId: documentos.versionActualId }).from(documentos).where(eq(documentos.nombre, nombre));
  await db.insert(textosDocumento).values({ versionId: doc.versionId!, version, estado: "texto", paginas: 2, texto, caracteres: texto.length });
  return doc;
}

describe("lecturasDeCitas", () => {
  it("relee los documentos citados y las citas pasan los mismos cotejos que las de Hugo", async () => {
    const { id } = await crearProyecto();
    await conTexto(id, "Predio La Esperanza.pdf");
    await conTexto(id, "Otro.pdf", "Nadie citó este documento");
    const fragmento = "El predio tiene 4.250 metros cuadrados";
    const r = await lecturasDeCitas(id, [{ documento: "predio la esperanza", fragmento }]);
    expect(r.errores).toEqual([]);
    expect(r.lecturas.map((l) => l.documento)).toEqual(["Predio La Esperanza.pdf"]);
    expect(cotejarSoportes("cumple", r.citas, r.lecturas)).toMatchObject({ documentos: ["Predio La Esperanza.pdf"] });
    expect(verificarCita(r.documentos, r.lecturas, r.citas[0], [4250])).toMatchObject({ cita: { pagina: 2, documento: "Predio La Esperanza.pdf" } });
    // El número no está, o la frase la inventó Claude.
    expect(verificarCita(r.documentos, r.lecturas, r.citas[0], [4500])).toHaveProperty("error");
    expect(cotejarSoportes("cumple", [{ ...r.citas[0], fragmento: "El predio está saneado y sin gravámenes" }], r.lecturas)).toHaveProperty("error");
  });

  it("solo sirve la versión vigente", async () => {
    const { id } = await crearProyecto();
    const doc = await conTexto(id, "CDP.pdf", "El certificado ampara 100 millones de pesos");
    const [nueva] = await db.insert(versionesDocumento).values({ documentoId: doc.id, numero: 2, storagePath: "x/cdp2.pdf", mimeType: "application/pdf", tamanoBytes: 1 }).returning();
    await db.insert(textosDocumento).values({ versionId: nueva.id, version: VERSION_EXTRACCION, estado: "texto", texto: "El certificado ampara 900 millones de pesos", caracteres: 43 });
    await db.update(documentos).set({ versionActualId: nueva.id }).where(eq(documentos.id, doc.id));
    const cita = { documento: "CDP.pdf", fragmento: "El certificado ampara 100 millones" };
    const r = await lecturasDeCitas(id, [cita]);
    expect(r.errores).toEqual([]);
    expect(r.lecturas[0].texto).toContain("900 millones");
    expect(cotejarSoportes("cumple", r.citas, r.lecturas)).toHaveProperty("error");
  });

  it("dice por qué un documento no respalda nada, y el cotejo también lo rechaza", async () => {
    const { id } = await crearProyecto();
    const ajeno = await crearProyecto({ nombre: "Otro proyecto" });
    await conTexto(ajeno.id, "Ajeno.pdf");
    const quitado = await conTexto(id, "Quitado.pdf");
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, quitado.id));
    await conTexto(id, "Viejo.pdf", TEXTO, VERSION_EXTRACCION - 1);
    await crearDocumentoConVersion(id, "Escaneado.pdf");
    const deHugo = await conTexto(id, "Certificado alcalde.docx");
    await db.insert(certificados).values({ proyectoId: id, tipo: "alcalde", ambito: "", estado: "listo", documentoId: deHugo.id });
    await conTexto(id, "Encuesta Pereira.pdf");
    await conTexto(id, "Encuesta Balboa.pdf");

    const fragmento = "El predio tiene 4.250 metros cuadrados";
    const nombres = ["Ajeno.pdf", "Quitado.pdf", "Viejo.pdf", "Escaneado.pdf", "Certificado alcalde.docx", "Encuesta"];
    const r = await lecturasDeCitas(id, nombres.map((documento) => ({ documento, fragmento })));
    expect(r.lecturas).toEqual([]);
    expect(new Map(r.errores.map((e) => [e.documento, e.error]))).toEqual(
      new Map([
        ["Ajeno.pdf", expect.stringContaining("no está en el expediente")],
        ["Quitado.pdf", expect.stringContaining("no está en el expediente")],
        ["Viejo.pdf", expect.stringContaining("texto vigente")],
        ["Escaneado.pdf", expect.stringContaining("texto vigente")],
        ["Certificado alcalde.docx", expect.stringContaining("documento original")],
        ["Encuesta", expect.stringContaining("Encuesta Balboa.pdf")],
      ]),
    );
    for (const cita of r.citas) expect(cotejarSoportes("cumple", [cita], r.lecturas)).toHaveProperty("error");
  });
});
