import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { empacarExtension, VERSION_EXTENSION } from "./paquete-extension";

describe("empacarExtension", () => {
  it("trae todo lo que nombra el manifest en una sola carpeta, sin los ejemplos", async () => {
    const { nombre, bytes } = await empacarExtension();
    const zip = await JSZip.loadAsync(bytes);
    const archivos = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name);
    expect(nombre).toBe(`Hugo para la MGA ${VERSION_EXTENSION}.zip`);
    expect(archivos.filter((a) => !a.startsWith("Hugo para la MGA/") || a.includes("ejemplos"))).toEqual([]);

    const manifest = JSON.parse(await zip.file("Hugo para la MGA/manifest.json")!.async("string"));
    expect(manifest.version).toBe(VERSION_EXTENSION);
    const nombrados = [...manifest.content_scripts[0].js, manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values<string>(manifest.icons), "lateral.js", "lateral.css"];
    expect(nombrados.filter((n) => !archivos.includes(`Hugo para la MGA/${n}`))).toEqual([]);
  });
});
