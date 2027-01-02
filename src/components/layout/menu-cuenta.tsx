"use client";

import { LogOutIcon, MonitorIcon, MoonIcon, PuzzleIcon, SettingsIcon, SparklesIcon, SunIcon, SunMoonIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useTema } from "@/components/providers/proveedor-tema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { esTema } from "@/lib/tema";

function inicialesDe(nombre: string, email: string): string {
  const fuente = nombre.trim() || email.trim();
  const partes = fuente.split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
  return fuente.slice(0, 2).toUpperCase();
}

/**
 * Pie del sidebar con la cuenta de la persona y un menú contextual de
 * preferencias (incluyendo selector de tema Sistema / Claro / Oscuro) y salida.
 * `ultimaNovedad` es el día de la última publicación, para saber sin entrar si hay algo reciente.
 */
export function MenuCuenta({ nombre, email, ultimaNovedad }: { nombre: string; email: string; ultimaNovedad: string }) {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { tema, cambiarTema } = useTema();
  const formularioSalida = useRef<HTMLFormElement>(null);
  const colapsada = state === "collapsed" && !isMobile;
  const iniciales = inicialesDe(nombre, email);
  const tieneNombre = Boolean(nombre.trim()) && nombre.trim().toLowerCase() !== email.trim().toLowerCase();

  const menu = (
    <DropdownMenuContent
      side={isMobile ? "top" : "right"}
      align="end"
      sideOffset={isMobile ? 10 : 18}
      className="w-64 rounded-2xl p-1.5 shadow-xl"
    >
      <DropdownMenuGroup>
        <DropdownMenuLabel>Cuenta</DropdownMenuLabel>
        <div className="px-2 py-1.5">
          {tieneNombre ? (
            <>
              <p className="truncate text-sm font-medium text-popover-foreground">{nombre}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </>
          ) : (
            <p className="truncate text-sm font-medium text-popover-foreground">{email}</p>
          )}
        </div>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>Preferencias</DropdownMenuLabel>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="rounded-lg px-2 py-1.5">
            <SunMoonIcon />
            Tema
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent sideOffset={12} className="w-44 rounded-xl p-1 shadow-xl">
            <DropdownMenuRadioGroup value={tema} onValueChange={(v) => esTema(v) && cambiarTema(v)}>
              <DropdownMenuRadioItem value="sistema" className="rounded-lg py-1.5 pl-2">
                <MonitorIcon />
                Sistema
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="claro" className="rounded-lg py-1.5 pl-2">
                <SunIcon />
                Claro
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="oscuro" className="rounded-lg py-1.5 pl-2">
                <MoonIcon />
                Oscuro
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="rounded-lg px-2 py-1.5"
        render={<Link href="/conectar-claude" onClick={() => isMobile && setOpenMobile(false)} />}
      >
        <Image src="/logos-ia/claude.svg" alt="" width={16} height={16} unoptimized className="size-4 shrink-0" />
        Conectar con Claude
      </DropdownMenuItem>
      <DropdownMenuItem
        className="rounded-lg px-2 py-1.5"
        render={<Link href="/extension-mga" onClick={() => isMobile && setOpenMobile(false)} />}
      >
        <PuzzleIcon />
        Extensión para la MGA Web
      </DropdownMenuItem>
      <DropdownMenuItem
        className="rounded-lg px-2 py-1.5"
        render={<Link href="/novedades" onClick={() => isMobile && setOpenMobile(false)} />}
      >
        <SparklesIcon />
        Novedades
        <span className="ml-auto text-xs text-muted-foreground">
          <span className="sr-only">última del </span>
          {ultimaNovedad}
        </span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        className="rounded-lg px-2 py-1.5"
        onClick={() => formularioSalida.current?.requestSubmit()}
      >
        <LogOutIcon />
        Cerrar sesión
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      <form ref={formularioSalida} action="/auth/signout" method="post" className="hidden" />
      {colapsada ? (
        <div className="flex flex-col items-center gap-1.5">
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Configuración y tema"
                        className="flex size-9 items-center justify-center rounded-full text-sidebar-foreground/75 outline-none ring-sidebar-ring transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2"
                      />
                    }
                  />
                }
              >
                <SettingsIcon className="size-4" aria-hidden />
              </TooltipTrigger>
              <TooltipContent side="right" align="center">
                Configuración y tema
              </TooltipContent>
            </Tooltip>
            {menu}
          </DropdownMenu>

          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        aria-label={`Cuenta de ${nombre}`}
                        className="flex size-9 items-center justify-center rounded-full bg-white/12 text-xs font-semibold text-sidebar-foreground outline-none ring-sidebar-ring transition-colors hover:bg-white/18 focus-visible:ring-2"
                      />
                    }
                  />
                }
              >
                {iniciales}
              </TooltipTrigger>
              <TooltipContent side="right" align="center">
                {nombre}
              </TooltipContent>
            </Tooltip>
            {menu}
          </DropdownMenu>
        </div>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label="Cuenta y preferencias"
                className="group/cuenta flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left outline-none ring-sidebar-ring transition-colors hover:bg-sidebar-accent focus-visible:ring-2 data-popup-open:bg-sidebar-accent"
              />
            }
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/12 text-xs font-semibold text-sidebar-foreground">
              {iniciales}
            </span>
            <span className="min-w-0 flex-1">
              {tieneNombre ? (
                <>
                  <span className="block truncate text-sm font-medium leading-tight text-sidebar-foreground">{nombre}</span>
                  <span className="block truncate text-xs text-sidebar-foreground/60">{email}</span>
                </>
              ) : (
                <span className="block truncate text-sm font-medium leading-tight text-sidebar-foreground">{email}</span>
              )}
            </span>
            <SettingsIcon
              className="size-4 shrink-0 text-sidebar-foreground/65 transition-transform duration-200 group-hover/cuenta:text-sidebar-foreground group-data-popup-open/cuenta:rotate-45"
              aria-hidden
            />
          </DropdownMenuTrigger>
          {menu}
        </DropdownMenu>
      )}
    </>
  );
}
