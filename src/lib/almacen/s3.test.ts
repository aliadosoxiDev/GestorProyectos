import { describe, expect, it } from "vitest";
import { almacenS3, disposicionDescarga } from "./s3";

const almacen = almacenS3({ endpoint: "https://cuenta.r2.cloudflarestorage.com", region: "auto", bucket: "documentos", accessKeyId: "a", secretAccessKey: "b" });

describe("almacenS3", () => {
  it("firma la subida sin exigir la suma de un cuerpo que aún no existe", async () => {
    const { url, cabeceras } = await almacen.firmarSubida("p1/acta.pdf", "application/pdf");
    const { origin, pathname, searchParams } = new URL(url);
    expect(origin + pathname).toBe("https://cuenta.r2.cloudflarestorage.com/documentos/p1/acta.pdf");
    expect([...searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
    expect(cabeceras).toEqual({ "Content-Type": "application/pdf" });
  });

  it("pone el nombre de la descarga en UTF-8 con respaldo en ASCII", () => {
    expect(disposicionDescarga('Cotización "año 1".pdf')).toBe(
      `attachment; filename="Cotizacion _ano 1_.pdf"; filename*=UTF-8''Cotizaci%C3%B3n%20%22a%C3%B1o%201%22.pdf`,
    );
  });
});
