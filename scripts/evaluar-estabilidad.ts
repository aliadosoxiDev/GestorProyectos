/**
 * Mide cuánto cambia el agente evaluador con el mismo expediente:
 *
 *   pnpm eval:estabilidad <proyectoId> [--n 5] [--votacion 3] [--quitar 15_] [--salida reporte.json]
 *
 * Evalúa el proyecto `n` veces con el proveedor activo (worker local o Claude)
 * sin tocar la base de datos, y reporta qué requisitos cambian de veredicto,
 * el rango del porcentaje de cumplimiento y en cuántas evaluaciones aparece
 * cada riesgo. Con `--votacion k`, cada evaluación son `k` corridas
 * consolidadas por mayoría, como en la app: así se mide la estabilidad del
 * resultado que ve el usuario. Las corridas van en serie (n × k llamadas).
 * En los requisitos con comprobaciones muestra la respuesta de cada una en
 * cada corrida y el veredicto del modelo frente al calculado. `--quitar prefijo`
 * (repetible) deja fuera, solo en memoria, los documentos cuyo nombre empieza
 * así: sirve para ver si el agente nota lo que falta.
 *
 * Corre con `--conditions=react-server` porque el agente importa `server-only`.
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { DetalleComprobaciones } from "../src/features/evaluaciones/domain/comprobaciones";
import { consolidarCorridas } from "../src/features/evaluaciones/domain/consolidar";
import { insumosConTextos } from "../src/features/evaluaciones/server/textos-evaluacion";
import { medirEstabilidad } from "../src/features/evaluaciones/domain/estabilidad";
import { cumplimientoDe } from "../src/features/evaluaciones/domain/pasos";
import type { SalidaEvaluador } from "../src/features/evaluaciones/schemas";
import { evaluarExpediente } from "../src/features/evaluaciones/server/evaluar-expediente";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    n: { type: "string", default: "5" },
    votacion: { type: "string", default: "1" },
    quitar: { type: "string", multiple: true, default: [] },
    salida: { type: "string" },
  },
});

const [proyectoId] = positionals;
const n = Number(values.n);
const votacion = Number(values.votacion);
if (!proyectoId || !Number.isInteger(n) || n < 2 || !Number.isInteger(votacion) || votacion < 1) {
  console.error("Uso: pnpm eval:estabilidad <proyectoId> [--n 5] [--votacion 3] [--quitar 15_] [--salida reporte.json]");
  process.exit(2);
}

const ABREVIATURA = { cumple: "C", parcial: "P", no_cumple: "F", no_aplica: "NA" } as const;

async function main() {
  const completos = await insumosConTextos(proyectoId);
  if (!completos) throw new Error(`Proyecto ${proyectoId} no existe`);
  const quitar = values.quitar;
  const insumos = {
    ...completos,
    documentos: completos.documentos.filter((d) => !quitar.some((q) => d.nombre.startsWith(q))),
  };
  if (quitar.length > 0) {
    const fuera = completos.documentos.filter((d) => !insumos.documentos.includes(d)).map((d) => d.nombre);
    console.log(`Sin: ${fuera.join(", ") || "ninguno coincide"}`);
  }
  const { modalidad, opcion, fase } = insumos.proyecto;
  console.log(`${insumos.proyecto.nombre}\n${modalidad}, ${opcion}, ${fase}. ${insumos.requisitos.length} requisitos, ${insumos.documentos.length} documentos.`);
  console.log(`${n} evaluaciones de ${votacion} ${votacion === 1 ? "corrida" : "corridas"} cada una.`);
  console.log("");

  const evaluaciones = [];
  let modelo = "";
  let preguntas: Record<string, string> = {};
  const detalles: DetalleComprobaciones[][] = [];
  for (let i = 1; i <= n; i++) {
    const corridas: SalidaEvaluador[] = [];
    for (let j = 1; j <= votacion; j++) {
      const inicio = Date.now();
      const resultado = await evaluarExpediente({ ...insumos, corrida: j });
      modelo = resultado.modelo;
      preguntas = resultado.preguntas;
      detalles.push(resultado.comprobaciones);
      corridas.push(resultado.salida);
      console.log(`  evaluación ${i}, corrida ${j}: ${Math.round((Date.now() - inicio) / 1000)} s`);
    }
    const salida = votacion > 1 ? consolidarCorridas(corridas, preguntas) : corridas[0];
    evaluaciones.push({ salida, corridas });
    console.log(`evaluación ${i}: ${cumplimientoDe(salida.resultados).porcentaje ?? "sin base"} %`);
  }

  const reporte = medirEstabilidad(evaluaciones.map((e) => e.salida));
  const estables = reporte.requisitos.filter((r) => r.estable).length;
  const porcentajes = reporte.porcentajes.filter((p) => p !== null);

  console.log(`\nModelo: ${modelo}`);
  console.log(`Requisitos estables: ${estables} de ${reporte.requisitos.length} (${Math.round(reporte.acuerdo * 100)} %)`);
  console.log(`Cumplimiento: ${porcentajes.join(", ")} (rango ${Math.min(...porcentajes)} a ${Math.max(...porcentajes)})\n`);
  for (const r of reporte.requisitos) {
    const fila = r.veredictos.map((v) => (v ? ABREVIATURA[v] : "-").padStart(3)).join(" ");
    console.log(`${r.codigo.padEnd(14)} ${fila}${r.estable ? "" : "   cambia"}`);
  }
  if (detalles.some((d) => d.length > 0)) imprimirComprobaciones(detalles);

  console.log("\nRiesgos (requisito: evaluaciones en que aparece)");
  for (const r of reporte.riesgos) console.log(`  ${(r.codigo ?? "general").padEnd(14)} ${r.evaluaciones} de ${n}`);

  if (values.salida) {
    await writeFile(
      values.salida,
      JSON.stringify({ proyectoId, modelo, n, votacion, reporte, evaluaciones, comprobaciones: detalles }, null, 2),
    );
    console.log(`\nDetalle completo en ${values.salida}`);
  }
}

/** Por corrida: la respuesta a cada comprobación y el veredicto del modelo frente al calculado. */
function imprimirComprobaciones(detalles: DetalleComprobaciones[][]) {
  const RESPUESTA = { si: "S", no: "N", no_aplica: "NA" } as const;
  const codigos = [...new Set(detalles.flat().map((d) => d.codigo))];
  for (const codigo of codigos) {
    const porCorrida = detalles.map((d) => d.find((x) => x.codigo === codigo));
    console.log(`\n${codigo} (columnas: corridas en orden)`);
    const ids = [...new Set(porCorrida.flatMap((d) => d?.respuestas.map((r) => r.id) ?? []))].sort((a, b) =>
      a.localeCompare(b, "es", { numeric: true }),
    );
    for (const id of ids) {
      const fila = porCorrida.map((d) => {
        const r = d?.respuestas.find((x) => x.id === id)?.respuesta;
        return (r ? RESPUESTA[r] : "-").padStart(3);
      });
      const estable = new Set(fila).size === 1;
      console.log(`  ${id.padEnd(12)} ${fila.join(" ")}${estable ? "" : "   cambia"}`);
    }
    console.log(`  ${"modelo".padEnd(12)} ${porCorrida.map((d) => (d ? ABREVIATURA[d.veredictoModelo] : "-").padStart(3)).join(" ")}`);
    console.log(`  ${"calculado".padEnd(12)} ${porCorrida.map((d) => (d ? ABREVIATURA[d.veredicto] : "-").padStart(3)).join(" ")}`);
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
