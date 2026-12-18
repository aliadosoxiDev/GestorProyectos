import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dimensionesImagen, logosDelExpediente } from "./logos";

describe("dimensionesImagen", () => {
  it("lee el ancho y el alto de un PNG", () => {
    const aliados = new Uint8Array(readFileSync("src/features/certificados/server/logos/aliados.png"));
    expect(dimensionesImagen(aliados)).toEqual({ extension: "png", ancho: 240, alto: 240 });
  });

  it("lee el ancho y el alto de un JPEG después de sus otros segmentos", () => {
    // SOI, un APP0 de 4 bytes de datos y un SOF0 con alto 287 y ancho 692.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x06, 0, 0, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x1f, 0x02, 0xb4, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(dimensionesImagen(jpeg)).toEqual({ extension: "jpeg", ancho: 692, alto: 287 });
  });

  it("no adivina con otros formatos", () => {
    expect(dimensionesImagen(new TextEncoder().encode("GIF89a no es un logo"))).toBeNull();
  });
});

describe("logosDelExpediente", () => {
  it("toma las imágenes cuyo nombre empieza por Logo, sin el de Aliados, a lo sumo dos", () => {
    const d = (nombre: string, mimeType = "image/png") => ({ nombre, mimeType });
    const docs = [
      d("LOGO SMP PRORISARALDA_VERTICAL (2).png"),
      d("LOGO aliados-logo-full.png"),
      d("Logo contribuyente.jpg", "image/jpeg"),
      d("Logo socio extra.png"),
      d("Logos del proyecto.pdf", "application/pdf"),
      d("Foto sede logo.png"),
    ];
    expect(logosDelExpediente(docs).map((x) => x.nombre)).toEqual(["Logo contribuyente.jpg", "LOGO SMP PRORISARALDA_VERTICAL (2).png"]);
  });
});
