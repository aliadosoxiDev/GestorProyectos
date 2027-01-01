/** El almacén de archivos de la prueba: una carpeta de este equipo, que después se puede abrir. */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Almacen } from "@/lib/almacen/tipos";

export function almacenSupabase(): Almacen {
  const raiz = process.env.MCP_PRUEBA_ARCHIVOS!;
  const en = (ruta: string) => path.join(raiz, ruta);
  const firmar = async (ruta: string) => `file://${en(ruta)}`;
  return {
    firmarSubida: async (ruta) => ({ url: await firmar(ruta), cabeceras: {} }),
    firmarLectura: firmar,
    descargar: async (ruta) => new Uint8Array(await readFile(en(ruta))),
    async subir(ruta, contenido) {
      await mkdir(path.dirname(en(ruta)), { recursive: true });
      await writeFile(en(ruta), contenido);
    },
    async mover(origen, destino) {
      await mkdir(path.dirname(en(destino)), { recursive: true });
      await rename(en(origen), en(destino));
    },
    async listar(carpeta) {
      const entradas = await readdir(en(carpeta), { withFileTypes: true }).catch(() => []);
      const ruta = (nombre: string) => (carpeta ? `${carpeta}/${nombre}` : nombre);
      const archivos = await Promise.all(
        entradas.filter((e) => e.isFile()).map(async (e) => {
          const { mtimeMs, size } = await stat(en(ruta(e.name)));
          return { ruta: ruta(e.name), creadoEn: mtimeMs, bytes: size };
        }),
      );
      return { archivos, subcarpetas: entradas.filter((e) => e.isDirectory()).map((e) => ruta(e.name)) };
    },
    async eliminar(rutas) {
      await Promise.all(rutas.map((r) => rm(en(r), { force: true })));
    },
  };
}
