import { CheckCircle2, FolderKanban, Send, UserCheck } from "lucide-react";
import type { EstadoProyecto } from "@/db/schema";
import type { ProyectoResumen } from "../types";

const CERRADOS: readonly EstadoProyecto[] = ["aprobado", "rechazado"];
const RADICADOS: readonly EstadoProyecto[] = ["radicado", ...CERRADOS];

/** Cifras de cabecera del tablero, calculadas sobre la misma lista que pinta las columnas. */
export function MetricasProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
  const cuenta = (estados: readonly EstadoProyecto[]) => proyectos.filter((p) => estados.includes(p.estado)).length;

  const activos = proyectos.length - cuenta(CERRADOS);
  const porRevisar = cuenta(["en_revision"]);
  const radicados = cuenta(RADICADOS);
  const aprobados = cuenta(["aprobado"]);
  const decididos = cuenta(CERRADOS);

  const metricas = [
    { titulo: "Proyectos activos", valor: String(activos), detalle: `${proyectos.length} en total`, Icono: FolderKanban },
    {
      titulo: "Esperan revisión humana",
      valor: String(porRevisar),
      detalle: porRevisar > 0 ? "Evaluaciones listas para aprobar" : "Nada pendiente",
      Icono: UserCheck,
    },
    { titulo: "Radicados", valor: String(radicados), detalle: `${cuenta(["listo"])} listos para radicar`, Icono: Send },
    {
      titulo: "Tasa de aprobación",
      valor: decididos > 0 ? `${Math.round((aprobados / decididos) * 100)} %` : "Sin datos",
      detalle: decididos > 0 ? `${aprobados} de ${decididos} decididos` : "Ningún proyecto decidido aún",
      Icono: CheckCircle2,
    },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metricas.map(({ titulo, valor, detalle, Icono }) => (
        <div key={titulo} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#121824]">
          <dt className="flex items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
            {titulo}
            <Icono className="size-4 text-slate-400 dark:text-slate-500" aria-hidden />
          </dt>
          <dd className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">{valor}</dd>
          <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{detalle}</dd>
        </div>
      ))}
    </dl>
  );
}
