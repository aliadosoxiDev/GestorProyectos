import { describe, expect, it } from "vitest";
import { buscadorDe, huellaTexto, MAX_HOJA_INDEXADA, type TextoConsultable } from "@/lib/ai/recuperacion";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { buscarFragmentos, type VersionIndexada } from "./buscar-fragmentos";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";

const relleno = (n: number) => Array.from({ length: n }, (_, i) => `Párrafo ${i} sobre el contexto general del municipio y su población.`).join("\n");

const TEXTOS = [
  {
    nombre: "ENCUESTA DIAGNÓSTICA_F - QUINCHÍA.docx",
    texto: `[Página 1]\nEducación en el municipio: 85 sedes educativas, 26 focalizadas.\n${relleno(30)}\n[Página 2]\n` +
      "La sede Alto Chuscal reporta velocidad nula. La sede Santa Teresita reporta velocidad nula.\n" + relleno(20),
  },
  {
    nombre: "Presupuesto general.xlsx",
    texto: "## Hoja: Cotizacion\nÍtem | Valor\nComputadores portátiles | 3.255.000\nInterventoría | 120.000\n" + relleno(15),
  },
  {
    nombre: "Catálogo AMP.xlsx",
    texto: "## Hoja: Catalogo\nCódigo | Descripción | Precio\n" +
      Array.from({ length: Math.ceil(MAX_HOJA_INDEXADA / 40) + 10 }, (_, i) => `${i} | Router 4G modelo ${i} | ${i * 10}`).join("\n") +
      "\n## Hoja: Resumen\nTotal de la cotización del acuerdo marco | 9.000.000\n",
  },
  {
    nombre: "Decreto calamidad pública.pdf",
    texto: "[Página 1]\nDecreto de calamidad pública por la emergencia invernal.\n[Página 2]\nSe declara la situación de desastre en Quinchía.\n",
  },
  {
    nombre: "Copia del decreto.pdf",
    texto: "[Página 1]\nDecreto de calamidad pública por la emergencia invernal.\n[Página 2]\nSe declara la situación de desastre en Quinchía.\n",
  },
];

async function expedienteIndexado() {
  const { id: proyectoId } = await crearProyecto();
  const versiones: VersionIndexada[] = [];
  const textos: TextoConsultable[] = [];
  for (const { nombre, texto } of TEXTOS) {
    const doc = await crearDocumentoConVersion(proyectoId, nombre);
    await guardarTextoDocumento({ versionId: doc.versionId, version: 3, estado: "texto", paginas: 0, texto, sha256: nombre });
    await indexarVersion(doc.versionId);
    versiones.push({ versionId: doc.versionId, documento: doc.id, titulo: nombre, huella: huellaTexto(texto) });
    textos.push({ documento: doc.id, titulo: nombre, version: null, texto });
  }
  return { versiones, textos };
}

const resumen = (r: Awaited<ReturnType<typeof buscarFragmentos>>) =>
  r.resultados.map(({ documento, pagina, desde, fragmento, huella }) => ({ documento, pagina, desde, fragmento, huella }));

describe("buscarFragmentos contra Postgres", () => {
  it("da los mismos resultados que el índice en memoria de lo mismo que se indexa", async () => {
    const { versiones, textos } = await expedienteIndexado();
    const enMemoria = buscadorDe(textos, { soloIndexables: true });
    for (const consulta of [
      "sedes focalizadas Quinchía",
      "Alto Chuscal velocidad nula",
      "velocidad nula",
      "computadores",
      "cotización",
      "precio acuerdo marco",
      "escuelas",
      "calamidad pública",
      "declara la situación de desastre",
      "router modelo",
      "palabra inexistente",
    ]) {
      const memoria = await enMemoria(consulta, 8, null);
      const postgres = await buscarFragmentos(versiones, consulta, 8, null);
      expect(resumen(postgres), consulta).toEqual(resumen(memoria));
      expect(postgres.sinCobertura, consulta).toEqual(memoria.sinCobertura);
    }
  });

  it("encuentra por concepto, conserva la página y cuenta una vez el fragmento repetido", async () => {
    const { versiones, textos } = await expedienteIndexado();

    const { resultados } = await buscarFragmentos(versiones, "escuelas", 8, null);
    expect(resultados[0]).toMatchObject({ titulo: TEXTOS[0].nombre, pagina: 1 });
    expect(textos[0].texto.slice(resultados[0].desde)).toMatch(new RegExp("^" + resultados[0].fragmento.slice(0, 40)));

    // La copia del decreto tiene los mismos fragmentos: queda el del primer documento.
    const repetido = await buscarFragmentos(versiones, "calamidad pública", 8, null);
    expect(repetido.resultados.map((r) => [r.titulo, r.pagina])).toEqual([["Decreto calamidad pública.pdf", 1], ["Decreto calamidad pública.pdf", 2]]);
  });

  it("busca en un solo documento y sin términos no devuelve nada", async () => {
    const { versiones } = await expedienteIndexado();

    const { resultados } = await buscarFragmentos([versiones[3]], "Quinchía", 8, null);
    expect(resultados.map((r) => r.titulo)).toEqual([TEXTOS[3].nombre]);
    expect((await buscarFragmentos(versiones, "de la", 8, null)).resultados).toEqual([]);
  });
});
