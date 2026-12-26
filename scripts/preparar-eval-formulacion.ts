/**
 * Deja un proyecto en Formulación en una COPIA de la base local, para medir a
 * Hugo en esa etapa con `pnpm eval:chat` sin cambiar el proyecto de verdad:
 *
 *   DATABASE_URL=postgresql://.../eval_formulacion tsx scripts/preparar-eval-formulacion.ts <proyectoId> [--sin-documento]
 *
 * Aprueba la evaluación que espera revisión y pone un presupuesto y un
 * documento técnico de prueba, cortos y con cifras inventadas: sirven para ver
 * qué herramientas elige Hugo, no para medir lo que redacta. Solo corre sobre una
 * base local cuyo nombre empieza por `eval_` (cómo se crea: `docs/operaciones/eval-chat.md`).
 */
import postgres from "postgres";
import type { DocumentoTecnico, Presupuesto, ValidacionFormulacion } from "../src/db/schema";
import { CAPITULOS } from "../src/features/formulacion/domain/capitulos";
import { cronogramaCompleto, partida, presupuestoCompleto } from "../test/fixtures/presupuesto";

const [proyectoId, opcion] = process.argv.slice(2);
const url = new URL(process.env.DATABASE_URL ?? "postgresql://falta/falta");
if (!proyectoId || !["127.0.0.1", "localhost"].includes(url.hostname) || !url.pathname.startsWith("/eval_")) {
  console.error("Uso: DATABASE_URL=<base local eval_...> tsx scripts/preparar-eval-formulacion.ts <proyectoId> [--sin-documento]");
  process.exit(2);
}

const presupuesto: Presupuesto = {
  ...presupuestoCompleto,
  componentes: [
    { id: "c1", nombre: "Dotación TIC", partidas: [partida({ concepto: "Portátil", valorUnitario: 2_900_000, cantidad: 700 })] },
    ...presupuestoCompleto.componentes.slice(1),
  ],
};

const PARRAFOS: Record<string, string> = {
  introduccion: "Este documento presenta el proyecto de dotación tecnológica para sedes educativas oficiales de Risaralda, financiado con Obras por Impuestos.",
  justificacion: "El proyecto es necesario porque las sedes educativas perdieron continuidad en el servicio. La dotación de equipos permite recuperar las clases.",
  sostenibilidad: "La Secretaría de Educación Departamental asume el mantenimiento de los equipos después de la entrega.",
  riesgos: "El riesgo principal es la variación de la TRM en equipos importados. Se mitiga con el rubro contingente.",
};

const documento: DocumentoTecnico = {
  nombreCorto: "Dotación TIC Risaralda",
  duracionMeses: 10,
  capitulos: CAPITULOS.map(({ id, titulo }) => ({
    id,
    bloques: [
      { tipo: "parrafo", texto: PARRAFOS[id] ?? `${titulo}: contenido de prueba para las sedes educativas oficiales del departamento.` },
      ...(id === "presupuesto" ? [{ tipo: "vista", cual: "presupuesto" } as const] : []),
    ],
    apartados: [],
  })),
  arbolProblemas: null,
  arbolObjetivos: null,
  vacios: [],
};

const validacion: ValidacionFormulacion = {
  pasa: true,
  resumen: "El documento es coherente con el modelo y el presupuesto.",
  observaciones: [
    { capitulo: "sostenibilidad", severidad: "media", detalle: "No dice con qué recursos se paga el mantenimiento.", sugerencia: "Nombrar la fuente de los recursos." },
  ],
};

async function main() {
  const sql = postgres(url.href, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      const movidos = await tx`update proyectos set estado = 'en_formulacion' where id = ${proyectoId} returning id`;
      if (movidos.length !== 1) throw new Error(`El proyecto ${proyectoId} no está en esta base`);
      await tx`update evaluaciones set estado = 'aprobada', revisada_en = now() where proyecto_id = ${proyectoId} and estado = 'esperando_revision'`;
      await tx`delete from presupuestos where proyecto_id = ${proyectoId}`;
      await tx`insert into presupuestos (proyecto_id, estado, presupuesto, cronograma, version, finalizado_en)
        values (${proyectoId}, 'listo', ${tx.json(presupuesto)}, ${tx.json(cronogramaCompleto)}, 1, now())`;
      await tx`delete from formulaciones where proyecto_id = ${proyectoId}`;
      if (opcion !== "--sin-documento") {
        await tx`insert into formulaciones (proyecto_id, estado, documento, validacion, rondas, pdf_path, finalizada_en)
          values (${proyectoId}, 'esperando_revision', ${tx.json(documento)}, ${tx.json(validacion)}, 1, 'eval/documento.pdf', now())`;
      }
    });
    console.log(`Listo: ${proyectoId} en Formulación ${opcion === "--sin-documento" ? "sin" : "con"} documento técnico, en ${url.pathname.slice(1)}.`);
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
