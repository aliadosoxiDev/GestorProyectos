import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { leerProductos } from "../src/features/biblioteca/lectores-dnp";
import * as XLSX from "xlsx";

/**
 * Convierte el catálogo de productos de la MGA que publica el DNP (Excel) en
 * `contenido/catalogo-dnp.json`, que `pnpm db:seed` carga en
 * `catalogo_productos_dnp` y `catalogo_indicadores_dnp`.
 *
 * El Excel se descarga a mano desde la página de catálogos del DNP. Trae una
 * fila por indicador de producto: el producto se repite en cada uno. Se toman
 * la hoja "Catálogo de productos" y la fecha de descarga de "Instrucciones de
 * uso", que es la versión del catálogo. Se dejan fuera los ODS y la EDT.
 *
 * Uso: pnpm catalogo-dnp:actualizar [ruta del Excel, por defecto ~/Downloads/CATALOGO_DE_PRODUCTOS.xlsx]
 */

async function main() {
  const ruta = process.argv[2] ?? join(homedir(), "Downloads", "CATALOGO_DE_PRODUCTOS.xlsx");
  const libro = XLSX.readFile(ruta);
  const salida = leerProductos(libro);
  const { version, indicadores } = salida;
  const destino = join(process.cwd(), "contenido", "catalogo-dnp.json");
  await writeFile(destino, `${JSON.stringify(salida)}\n`);
  console.log(`✓ ${destino}: versión ${version}, ${salida.productos.length} productos y ${indicadores.length} indicadores`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
