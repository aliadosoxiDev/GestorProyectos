"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Usuario } from "@/lib/auth";
import { actualizarRequisito as guardarRequisito } from "./data/actualizar-requisito";
import { cambiarActivoRequisito } from "./data/cambiar-activo-requisito";
import { codigoEnUso } from "./data/codigo-en-uso";
import { crearRequisito as insertarRequisito } from "./data/crear-requisito";
import { moverRequisito as guardarOrden } from "./data/mover-requisito";
import { obtenerRequisito } from "./data/obtener-requisito";
import { catalogoSchema, requisitoSchema, type ErroresRequisito } from "./schemas";

/**
 * El catálogo guía todas las evaluaciones: solo lo editan las personas
 * administradoras (`admin` en `accesos` o en `ADMIN_EMAILS`). Cada acción valida sesión, permiso y entrada.
 */

export type ResultadoRequisito = { ok: true } | { errores: ErroresRequisito };

const CODIGO_REPETIDO: ResultadoRequisito = { errores: { codigo: ["Ya hay un requisito con ese código en esta lista"] } };

function exigirAdmin(usuario: Usuario) {
  if (!usuario.admin) throw new Error("Solo un administrador puede editar el catálogo de requisitos");
}

export async function crearRequisito(
  catalogo: z.input<typeof catalogoSchema>,
  input: z.input<typeof requisitoSchema>,
): Promise<ResultadoRequisito> {
  exigirAdmin(await requireUser());
  const lista = catalogoSchema.parse(catalogo);
  const parsed = requisitoSchema.safeParse(input);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const creado = await insertarRequisito(lista, parsed.data);
  if (!creado) return CODIGO_REPETIDO;
  refresh();
  return { ok: true };
}

export async function actualizarRequisito(requisitoId: string, input: z.input<typeof requisitoSchema>): Promise<ResultadoRequisito> {
  exigirAdmin(await requireUser());
  const id = z.uuid().parse(requisitoId);
  const parsed = requisitoSchema.safeParse(input);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const requisito = await obtenerRequisito(id);
  if (!requisito) throw new Error("Requisito no encontrado");
  if (await codigoEnUso(requisito, parsed.data.codigo, id)) return CODIGO_REPETIDO;

  await guardarRequisito(id, parsed.data);
  refresh();
  return { ok: true };
}

export async function cambiarActivo(requisitoId: string, activo: boolean) {
  exigirAdmin(await requireUser());
  const id = z.uuid().parse(requisitoId);
  if (!(await cambiarActivoRequisito(id, z.boolean().parse(activo)))) throw new Error("Requisito no encontrado");
  refresh();
}

export async function moverRequisito(requisitoId: string, direccion: "subir" | "bajar") {
  exigirAdmin(await requireUser());
  const id = z.uuid().parse(requisitoId);
  if (!(await guardarOrden(id, z.enum(["subir", "bajar"]).parse(direccion)))) throw new Error("Requisito no encontrado");
  refresh();
}
