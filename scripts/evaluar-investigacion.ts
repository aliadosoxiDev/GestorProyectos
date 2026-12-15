/**
 * Mide la investigación del territorio con proyectos reales:
 *
 *   pnpm eval:investigacion <proyectoId...> [--n 2] [--esperados esperados.json] [--salida reporte.json]
 *
 * Investiga cada proyecto `n` veces con el proveedor activo, sin tocar la base
 * de datos, y reporta por corrida qué pasó con los hallazgos en el cotejo
 * (cita exacta, cita con tildes corregidas, cifras sin respaldo, citas no
 * encontradas, URL no consultadas), las búsquedas, las páginas y los tokens.
 *
 * `--esperados` es un JSON `{ "<proyectoId>": ["frase", ...] }` con datos que un
 * buen informe debería traer, por ejemplo una cifra del DANE o el BPIN de un
 * antecedente. Se buscan en el informe sin mayúsculas ni tildes. Así se mide si
 * la investigación encuentra lo que importa, no solo si cita bien.
 *
 * Gasta dinero: cada corrida son búsquedas web (Claude o Tavily) y dos llamadas
 * al modelo. `--salida` guarda los informes completos para revisarlos a mano.
 *
 * Corre con `--conditions=react-server` porque la investigación importa `server-only`.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { investigarTerritorio, type Investigacion } from "../src/features/ideacion/server/investigar";
import { obtenerProyecto } from "../src/features/proyectos/data/obtener-proyecto";

const { values, positionals: ids } = parseArgs({
  allowPositionals: true,
  options: {
    n: { type: "string", default: "1" },
    esperados: { type: "string" },
    salida: { type: "string" },
  },
});

const n = Number(values.n);
if (ids.length === 0 || !Number.isInteger(n) || n < 1) {
  console.error("Uso: pnpm eval:investigacion <proyectoId...> [--n 2] [--esperados esperados.json] [--salida reporte.json]");
  process.exit(2);
}

const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
const porcentaje = (parte: number, total: number) => (total ? `${Math.round((parte / total) * 100)} %` : "sin datos");

type Corrida = Omit<Investigacion, "fuentes"> & { proyectoId: string; segundos: number; paginas: number; faltantes: string[] };

async function main() {
  const esperados: Record<string, string[]> = values.esperados ? JSON.parse(await readFile(values.esperados, "utf8")) : {};
  const corridas: Corrida[] = [];

  for (const id of ids) {
    const proyecto = await obtenerProyecto(id);
    if (!proyecto) throw new Error(`Proyecto ${id} no existe`);
    console.log(`\n${proyecto.nombre} (${[proyecto.municipios.join(", "), proyecto.departamento].filter(Boolean).join(", ")})`);

    for (let i = 1; i <= n; i++) {
      const inicio = Date.now();
      const resultado = await investigarTerritorio(proyecto, { indicaciones: null, documentos: proyecto.documentos.map((d) => d.nombre) });
      if (!resultado) throw new Error("El proveedor activo no busca en internet: configura TAVILY_API_KEY o SEARXNG_URL");
      const { fuentes, ...resto } = resultado;
      const informe = plano(resultado.informe);
      const faltantes = (esperados[id] ?? []).filter((e) => !informe.includes(plano(e)));
      const corrida = { ...resto, proyectoId: id, segundos: Math.round((Date.now() - inicio) / 1000), paginas: fuentes.length, faltantes };
      corridas.push(corrida);

      const c = resultado.cotejo;
      const conCita = c.citaExacta + c.citaFlexible;
      console.log(
        `  corrida ${i}: ${corrida.segundos} s, ${resultado.busquedas} búsquedas, ${corrida.paginas} páginas, ` +
          `${resultado.usage.entrada + resultado.usage.cacheLectura + resultado.usage.cacheEscritura} tokens de entrada`,
      );
      console.log(
        `    ${c.hallazgos} hallazgos. Con cita ${conCita} (${porcentaje(conCita, c.hallazgos)}), ` +
          `${c.citaFlexible} solo con tildes o comillas corregidas, ${c.cifrasSinRespaldo} con cifras fuera de la cita. ` +
          `Sin respaldo: ${c.citaNoEncontrada} citas no encontradas, ${c.urlNoConsultada} URL no consultadas, ` +
          `${c.sinUrl - c.urlNoConsultada} sin URL. ${c.nativaSinLectura} fuentes nativas sin lectura.`,
      );
      if (esperados[id]) {
        console.log(`    Esperados: ${esperados[id].length - faltantes.length} de ${esperados[id].length}` + (faltantes.length ? `. Faltan: ${faltantes.join(" | ")}` : ""));
      }
    }
  }

  const suma = (f: (c: Corrida) => number) => corridas.reduce((s, c) => s + f(c), 0);
  const hallazgos = suma((c) => c.cotejo.hallazgos);
  const totalEsperados = suma((c) => esperados[c.proyectoId]?.length ?? 0);
  console.log(`\nTotal de ${corridas.length} corridas`);
  console.log(`  Hallazgos con cita comprobada: ${porcentaje(suma((c) => c.cotejo.citaExacta + c.cotejo.citaFlexible), hallazgos)} de ${hallazgos}`);
  console.log(`  Con cifras fuera de la cita: ${porcentaje(suma((c) => c.cotejo.cifrasSinRespaldo), hallazgos)}`);
  console.log(`  Pasan a «Sin confirmar»: ${porcentaje(suma((c) => c.cotejo.citaNoEncontrada + c.cotejo.sinUrl), hallazgos)}`);
  if (totalEsperados) console.log(`  Esperados encontrados: ${porcentaje(totalEsperados - suma((c) => c.faltantes.length), totalEsperados)}`);
  console.log(`  Búsquedas por corrida: ${(suma((c) => c.busquedas) / corridas.length).toFixed(1)}`);

  if (values.salida) {
    await writeFile(values.salida, JSON.stringify(corridas, null, 2));
    console.log(`\nInformes en ${values.salida}`);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
