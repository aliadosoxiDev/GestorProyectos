"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { leerMemoria } from "./data/leer-memoria";
import { guardarMemoria } from "./data/guardar-memoria";
import { memoriaSchema, type Memoria } from "./schemas";

export async function consultarMemoria(proyectoId: string) {
  await requireUser();
  return leerMemoria(z.uuid().parse(proyectoId));
}

export async function editarMemoria(datos: Memoria) {
  await requireUser();
  return guardarMemoria(memoriaSchema.parse(datos), { descartarFallo: true });
}
