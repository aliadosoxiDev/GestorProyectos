"use client";

import { ChevronDown, FileUpIcon, FolderUp, LinkIcon, Loader2, Plus, UserRoundCog } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconoDrive } from "./icono-drive";
import { ACEPTA_DOCUMENTOS } from "../domain/archivos-admitidos";
import type { VinculoDrive } from "./tarjeta-drive";
import type { Subida } from "./use-subir-documentos";

/** Todas las formas de agregar documentos al expediente, en un solo menú. */
export function BotonAgregar({ subida, vinculo }: { subida: Subida; vinculo: VinculoDrive }) {
  const archivosRef = useRef<HTMLInputElement>(null);
  const carpetaRef = useRef<HTMLInputElement>(null);
  const ocupado = subida.pendiente || vinculo.ocupado;

  const elegidos = (e: ChangeEvent<HTMLInputElement>) => {
    void subida.subir(Array.from(e.target.files ?? []));
    e.target.value = "";
  };

  async function copiarDeDrive() {
    const archivos = await vinculo.elegirArchivos();
    if (archivos.length > 0) await subida.subir(archivos.map((a) => a.archivo));
  }

  return (
    <>
      <input ref={archivosRef} type="file" multiple hidden accept={ACEPTA_DOCUMENTOS} onChange={elegidos} />
      <input
        // React no tipa `webkitdirectory`: se pone a mano para elegir carpetas.
        ref={(el) => {
          el?.setAttribute("webkitdirectory", "");
          carpetaRef.current = el;
        }}
        type="file"
        hidden
        onChange={elegidos}
      />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button disabled={ocupado} />}>
          {ocupado ? <Loader2 className="animate-spin" /> : <Plus />}
          {subida.pendiente ? "Subiendo" : vinculo.abriendoPicker ? "Abriendo Drive" : vinculo.pendiente ? "Vinculando" : "Agregar"}
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => archivosRef.current?.click()}>
            <FileUpIcon />
            Subir archivos
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => carpetaRef.current?.click()}>
            <FolderUp />
            Subir una carpeta
          </DropdownMenuItem>
          {(vinculo.archivosDisponibles || vinculo.correo) && <DropdownMenuSeparator />}
          {vinculo.archivosDisponibles && (
            <DropdownMenuItem onClick={() => void copiarDeDrive()}>
              <IconoDrive className="size-4" />
              <span>
                Copiar archivos de Drive
                <span className="block text-xs text-muted-foreground">Una sola vez, sin sincronizar</span>
              </span>
            </DropdownMenuItem>
          )}
          {vinculo.correo && (
            <>
              {vinculo.pickerDisponible && (
                <>
                  <DropdownMenuItem onClick={() => void vinculo.elegirConPicker()}>
                    <IconoDrive className="size-4" />
                    Vincular carpeta de Google Drive
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void vinculo.elegirConPicker(true)}>
                    <UserRoundCog />
                    Usar otra cuenta de Drive
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem onClick={() => vinculo.mostrarEnlace(true)}>
                <LinkIcon />
                Pegar enlace de Drive
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
