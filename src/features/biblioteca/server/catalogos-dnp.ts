import "server-only";
import * as XLSX from "xlsx";
import { parametros } from "../../../../contenido/parametros-evaluacion.json";
import { leerComplementarios, leerProductos } from "../lectores-dnp";

export function prepararCatalogo(slug: string, archivo: string, contenido: Uint8Array, sha256: string, ahora: Date) {
  const libro = XLSX.read(contenido, { type: "array" });
  if (slug === "dnp-productos") {
    const productos = leerProductos(libro);
    return { version: productos.version, catalogo: { productos } };
  }
  if (slug !== "dnp-complementarios") throw new Error("Catálogo desconocido del DNP.");
  const catalogos = leerComplementarios(libro, archivo, sha256);
  const piloto = parametros.find((p) => p.catalogos === "catalogos-rpc-mga.json");
  if (!piloto) throw new Error("Falta la configuración del piloto MGA general.");
  const version = sha256.slice(0, 8);
  const codigo = `mga-general-${version}`;
  const inicial = piloto.codigo === codigo;
  return {
    version,
    catalogo: {
      parametros: {
        codigo,
        catalogos,
        piloto: piloto.piloto,
        nombre: inicial ? piloto.nombre : `${piloto.nombre} (${version})`,
        tasaDescuento: piloto.tasaDescuento,
        fuente: piloto.fuente.replace(piloto.codigo.slice(-8), version),
        vigenteDesde: inicial ? piloto.vigenteDesde : new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(ahora),
      },
    },
  };
}
