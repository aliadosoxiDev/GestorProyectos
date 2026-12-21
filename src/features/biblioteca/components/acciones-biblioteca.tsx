"use client";

import { PencilLineIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useRefrescoPeriodico } from "@/components/estado/auto-refresco";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { eliminarDocumentoBiblioteca, sincronizarBiblioteca } from "../actions";
import { esCategoriaDeProyecto } from "../domain/categorias";
import { DNP } from "../domain/fuentes";
import { filtroBibliotecaSchema, hrefBiblioteca, type DestinoSubida, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca, ResumenSincronizacion } from "../server/biblioteca";
import { FormularioDocumento } from "./formulario-documento";
import { SubirDocumento } from "./subir-documento";

/**
 * La carpeta abierta en la biblioteca, si hay una: su categoría y, en las de
 * proyectos, la subcarpeta. La lista la lleva en la URL (sin pasar por el
 * servidor), así que se lee al abrir.
 */
function carpetaAbierta(): DestinoSubida | undefined {
  const { categoria, proyecto } = filtroBibliotecaSchema.parse(Object.fromEntries(new URLSearchParams(window.location.search)));
  if (!categoria) return undefined;
  return proyecto && esCategoriaDeProyecto(categoria) ? { categoria, nombre: proyecto } : { categoria };
}

/** Botón para subir un archivo nuevo. Solo lo ven quienes administran la biblioteca. */
export function SubirDocumentoBiblioteca() {
  const [abierto, setAbierto] = useState(false);
  // Una apertura nueva arranca con el formulario vacío.
  const [vez, setVez] = useState(0);
  const [destino, setDestino] = useState<DestinoSubida>();

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDestino(carpetaAbierta());
          setVez((v) => v + 1);
          setAbierto(true);
        }}
        className="inline-flex cursor-pointer items-center gap-x-2 rounded-full border border-slate-200 bg-white py-1.5 pr-4 pl-2 text-sm font-medium text-slate-900 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-[#151923] dark:text-slate-100 dark:hover:bg-[#1e2432]"
      >
        <OrbeHugo className="size-6" />
        <span>Subir documento</span>
      </button>
      <SubirDocumento key={vez} abierto={abierto} onAbierto={setAbierto} destino={destino} />
    </>
  );
}

/** Editar los datos o retirar un archivo subido desde la app. */
export function AccionesDocumento({ archivo, filtro }: { archivo: ArchivoBiblioteca; filtro: FiltroBiblioteca }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [vez, setVez] = useState(0);
  const [pendiente, iniciar] = useTransition();
  // Mientras Hugo lo ubica, su clasificación pisaría lo editado. Uno dañado se retira y se sube otra vez.
  const sinEditar = archivo.subido?.estado === null || archivo.subido?.estado === "danado";

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={sinEditar}
        title={archivo.subido?.estado === null ? "Hugo todavía lo está ubicando" : undefined}
        onClick={() => {
          setVez((v) => v + 1);
          setAbierto(true);
        }}
      >
        <PencilLineIcon />
        Editar
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pendiente}
        className="text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
        onClick={() => {
          if (!window.confirm(`¿Retirar "${archivo.titulo}" de la biblioteca? Hugo dejará de consultarlo.`)) return;
          iniciar(async () => {
            try {
              await eliminarDocumentoBiblioteca(archivo.id);
              router.replace(hrefBiblioteca(filtro));
            } catch {
              window.alert(`No se pudo retirar "${archivo.titulo}". Inténtalo de nuevo.`);
            }
          });
        }}
      >
        <Trash2Icon />
        Retirar
      </Button>
      <FormularioDocumento key={vez} abierto={abierto} onAbierto={setAbierto} documento={archivo} />
    </>
  );
}

/** Mientras haya archivos extrayendo texto o una sincronización en curso, vuelve a pedir la página. */
export function RefrescarMientrasProcesa({ pendientes, sincronizando = false }: { pendientes: number; sincronizando?: boolean }) {
  useRefrescoPeriodico(pendientes > 0 || sincronizando, 8_000);
  return null;
}

/** Muestra la última verificación de la ART y el DNP. Los administradores pueden repetirla. */
export function BarraSincronizacion({
  sincronizaciones,
  admin,
}: {
  sincronizaciones: ResumenSincronizacion[];
  admin: boolean;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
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
  const enCurso = pendiente || sincronizaciones.some((s) => s.estado === "en_curso");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
      <div className="flex min-w-0 grow basis-3xl flex-col gap-x-6 gap-y-3 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="font-medium text-slate-800 dark:text-slate-100">Fuentes oficiales</span>
        {entidades.map(({ logo, ancho, nombre, fuentes }) => (
          <div key={logo} className="flex min-w-0 items-center gap-3 sm:flex-auto sm:basis-72">
            <Image src={logo} alt={nombre} width={ancho} height={200} sizes="104px" className="h-auto w-20 shrink-0 rounded-md bg-white p-1 sm:w-26" />
            <div className="min-w-0 space-y-1 wrap-anywhere">
              {fuentes.map((sync) => {
                const ultima = sync.ultimaVerificacionEn ? formatoFechaHoraCorta(sync.ultimaVerificacionEn) : null;
                const cambios = sync.nuevosUltimoCiclo + sync.actualizadosUltimoCiclo;
                return (
                  <span key={sync.fuente} className="flex flex-wrap gap-x-1.5">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{sync.nombre}:</span>
                    {sync.estado === "en_curso" || pendiente ? (
                      <span>validando...</span>
                    ) : sync.estado === "error" && sync.error ? (
                      <span className="text-red-600 dark:text-red-400">{sync.error}</span>
                    ) : ultima ? (
                      <span>
                        {ultima}
                        {cambios > 0 ? `, ${cambios} actualizado${cambios === 1 ? "" : "s"}` : ", al día"}
                      </span>
                    ) : (
                      <span>pendiente de primera sincronización</span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
        {errorLocal && <span className="text-red-600 dark:text-red-400">{errorLocal}</span>}
      </div>

      {admin && (
        <Button
          variant="outline"
          size="sm"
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
    </div>
  );
}
