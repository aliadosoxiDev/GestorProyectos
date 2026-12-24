"use client";

import { ChevronDownIcon, RefreshCwIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatoFechaCorta, formatoFechaHoraCorta } from "@/lib/formato";
import { sincronizarBiblioteca } from "../actions";
import { DNP } from "../domain/fuentes";
import type { ResumenSincronizacion } from "../server/biblioteca";

const PUNTO = {
  bien: "bg-emerald-500",
  curso: "animate-pulse bg-blue-500",
  error: "bg-red-500",
  pendiente: "bg-amber-500",
} as const;

/** Una línea para todas las fuentes. La fecha es la de la que lleva más tiempo sin verificarse. */
function resumir(sincronizaciones: ResumenSincronizacion[], enCurso: boolean): { tono: keyof typeof PUNTO; texto: string } {
  if (enCurso) return { tono: "curso", texto: "Sincronizando fuentes oficiales" };
  if (sincronizaciones.some((s) => s.estado === "error")) return { tono: "error", texto: "Revisa las fuentes oficiales" };
  const fechas = sincronizaciones.flatMap((s) => (s.ultimaVerificacionEn ? [s.ultimaVerificacionEn] : [])).sort();
  if (!fechas.length || fechas.length < sincronizaciones.length) return { tono: "pendiente", texto: "Fuentes oficiales por sincronizar" };
  return { tono: "bien", texto: `Fuentes oficiales al día, ${formatoFechaCorta(fechas[0])}` };
}

/**
 * Última verificación de la ART y el DNP: una línea discreta que solo llama la
 * atención si algo falla. Al abrirla está el detalle, y los administradores
 * pueden repetir la sincronización.
 */
export function EstadoFuentes({ sincronizaciones, admin }: { sincronizaciones: ResumenSincronizacion[]; admin: boolean }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const enCurso = pendiente || sincronizaciones.some((s) => s.estado === "en_curso");
  const { tono, texto } = errorLocal ? { tono: "error" as const, texto: "Revisa las fuentes oficiales" } : resumir(sincronizaciones, enCurso);
  const entidades = [
    {
      logo: "/biblioteca/art.png",
      ancho: 407,
      nombre: "Agencia de Renovación del Territorio",
      fuentes: sincronizaciones.filter((s) => s.fuente !== DNP),
    },
    {
      logo: "/biblioteca/dnp.png",
      ancho: 418,
      nombre: "Departamento Nacional de Planeación",
      fuentes: sincronizaciones.filter((s) => s.fuente === DNP),
    },
  ];

  return (
    <Popover>
      <PopoverTrigger
        className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-colors hover:bg-slate-200/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:bg-white/10 ${
          tono === "error" ? "text-red-700 dark:text-red-400" : "text-slate-600 dark:text-slate-300"
        }`}
      >
        <span className={`size-2 shrink-0 rounded-full ${PUNTO[tono]}`} aria-hidden />
        <span>{texto}</span>
        <ChevronDownIcon className="size-3.5 opacity-70" />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-96 space-y-4 p-4">
        {entidades.map(({ logo, ancho, nombre, fuentes }) => (
          <div key={logo} className="flex items-center gap-3">
            <Image src={logo} alt={nombre} width={ancho} height={200} sizes="96px" className="h-auto w-24 shrink-0 rounded-md bg-white p-1" />
            <ul className="min-w-0 flex-1 space-y-2 wrap-anywhere">
              {fuentes.map((s) => {
                const cambios = s.nuevosUltimoCiclo + s.actualizadosUltimoCiclo;
                return (
                  <li key={s.fuente}>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{s.nombre}</p>
                    {s.estado === "en_curso" || pendiente ? (
                      <p>Validando...</p>
                    ) : s.estado === "error" ? (
                      <p className="text-red-600 dark:text-red-400">{s.error ?? "La última sincronización falló."}</p>
                    ) : s.ultimaVerificacionEn ? (
                      <p className="text-slate-600 dark:text-slate-400">
                        {formatoFechaHoraCorta(s.ultimaVerificacionEn)}
                        {cambios > 0 ? `, ${cambios} actualizado${cambios === 1 ? "" : "s"}` : ", al día"}
                      </p>
                    ) : (
                      <p className="text-slate-600 dark:text-slate-400">Pendiente de primera sincronización</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {errorLocal && <p role="alert" className="text-red-600 dark:text-red-400">{errorLocal}</p>}
        {admin && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            disabled={enCurso}
            onClick={() => {
              setErrorLocal(null);
              iniciar(async () => {
                const res = await sincronizarBiblioteca();
                if ("error" in res) setErrorLocal(res.error);
                else router.refresh();
              });
            }}
          >
            <RefreshCwIcon className={enCurso ? "animate-spin" : undefined} />
            {enCurso ? "Sincronizando" : "Sincronizar ahora"}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
