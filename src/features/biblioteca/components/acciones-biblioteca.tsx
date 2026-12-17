"use client";

import { PencilLineIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { eliminarDocumentoBiblioteca } from "../actions";
import { esCategoriaDeProyecto } from "../domain/categorias";
import { filtroBibliotecaSchema, hrefBiblioteca, type DestinoSubida, type FiltroBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";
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

/** Mientras haya archivos cuyo texto se está extrayendo, vuelve a pedir la página para ver cuándo terminan. */
export function RefrescarMientrasProcesa({ pendientes }: { pendientes: number }) {
  const router = useRouter();
  useEffect(() => {
    if (pendientes === 0) return;
    const intervalo = window.setInterval(() => router.refresh(), 4_000);
    return () => window.clearInterval(intervalo);
  }, [pendientes, router]);
  return null;
}
