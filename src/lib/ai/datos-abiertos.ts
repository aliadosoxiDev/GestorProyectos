import "server-only";
import { z } from "zod";
import type { DocumentoWeb } from "./lectura-web";

const catalogo = z.object({
  results: z.array(z.object({
    resource: z.object({ id: z.string(), name: z.string(), attribution: z.string().nullish(), columns_field_name: z.array(z.string()).nullish() }),
  })),
});

/** Solo catálogo colombiano y consultas de texto libre, sin expresiones SQL del modelo. */
export async function datosAbiertos(consulta: string, conjunto?: string): Promise<DocumentoWeb> {
  if (conjunto && !/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(conjunto)) throw new Error("Identificador inválido");
  const url = conjunto
    ? new URL(`https://www.datos.gov.co/resource/${conjunto}.json`)
    : new URL("https://api.us.socrata.com/api/catalog/v1");
  url.search = new URLSearchParams(conjunto
    ? { $q: consulta, $limit: "5" }
    : { domains: "www.datos.gov.co", only: "datasets", q: consulta, limit: "6" }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: "error", cache: "no-store" });
  if (!res.ok) throw new Error(`Datos Abiertos respondió HTTP ${res.status}`);
  const json = await res.json();
  const filas = conjunto
    ? z.array(z.record(z.string(), z.unknown())).parse(json)
    : catalogo.parse(json).results.map(({ resource: r }) => ({
        conjunto: r.id, nombre: r.name, entidad: r.attribution, columnas: r.columns_field_name?.slice(0, 20),
      }));
  return { url: url.href, titulo: conjunto ? `Datos Abiertos ${conjunto}` : "Catálogo de Datos Abiertos", pdf: false,
    paginas: [filas.map((f) => JSON.stringify(f)).join("\n")] };
}
