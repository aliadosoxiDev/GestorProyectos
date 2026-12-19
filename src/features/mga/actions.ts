"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { requireUser } from "@/lib/auth";
import { buscarCatalogoDnp } from "./data/buscar-catalogo-dnp";
import { obtenerProductosDnp } from "./data/obtener-productos-dnp";
import { armarModeloMga } from "./server/armar-modelo-mga";
import { candidatosRespaldo, editarModeloMga as editar, fijarCifra, respaldarCifra, type CandidatoRespaldo } from "./server/editar-modelo-mga";
import { operacionEstructuralSchema, rutaDatoSchema, valorDatoSchema } from "./schemas";

const proyectoSchema = z.object({ proyectoId: z.uuid() });

/**
 * Vuelve a armar el modelo MGA con la idea aprobada, los árboles de la
 * formulación y el presupuesto vigentes. Conserva los ids y lo editado que
 * sigue teniendo sentido.
 */
export async function actualizarModeloMga(input: z.input<typeof proyectoSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { proyectoId } = proyectoSchema.parse(input);
  const version = await armarModeloMga(proyectoId);
  if (version !== null) await avisarDatosCambiados(proyectoId);
  refresh();
  return version === null ? { error: "Todavía no hay idea aprobada, documento técnico ni presupuesto de donde armarlo." } : null;
}

const editarSchema = proyectoSchema.extend({ operaciones: z.array(operacionEstructuralSchema).min(1).max(25) });

/** Cambia la estructura o los textos del modelo desde el panel. Queda como cambiado por quien lo hizo. */
export async function editarModeloMga(input: z.input<typeof editarSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, operaciones } = editarSchema.parse(input);
  const resultado = await editar(proyectoId, usuario.id, () => operaciones);
  if (!resultado) await avisarDatosCambiados(proyectoId);
  refresh();
  return resultado;
}

const cifraSchema = proyectoSchema.extend({ ruta: rutaDatoSchema, valor: valorDatoSchema.nullable() });

/** Fija una cifra del modelo: queda confirmada por quien la escribe. Con el mismo valor, la confirma y conserva su cita. */
export async function fijarCifraModeloMga(input: z.input<typeof cifraSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, ruta, valor } = cifraSchema.parse(input);
  const resultado = await fijarCifra(proyectoId, usuario.id, ruta, valor);
  if (!resultado) await avisarDatosCambiados(proyectoId);
  refresh();
  return resultado;
}

const rutaSchema = proyectoSchema.extend({ ruta: rutaDatoSchema });

/** Hasta tres fragmentos del expediente que traen la cifra, para respaldarla con un clic. No llama al modelo. */
export async function buscarRespaldoCifra(input: z.input<typeof rutaSchema>): Promise<{ candidatos: CandidatoRespaldo[] } | { error: string }> {
  await requireUser();
  const { proyectoId, ruta } = rutaSchema.parse(input);
  return candidatosRespaldo(proyectoId, ruta);
}

const respaldarSchema = rutaSchema.extend({ versionId: z.uuid(), orden: z.number().int().nonnegative() });

/** Deja una cifra con fuente con el fragmento del expediente que eligió una persona. */
export async function respaldarCifraModeloMga(input: z.input<typeof respaldarSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, ruta, versionId, orden } = respaldarSchema.parse(input);
  const resultado = await respaldarCifra(proyectoId, usuario.id, ruta, versionId, orden);
  if (!resultado) await avisarDatosCambiados(proyectoId);
  refresh();
  return resultado;
}

const textoSchema = z.object({ texto: z.string().max(200) });

/** Productos del catálogo del DNP por código o nombre, para elegir el de un producto del modelo. */
export async function buscarProductosDnp(input: z.input<typeof textoSchema>) {
  await requireUser();
  const { texto } = textoSchema.parse(input);
  return buscarCatalogoDnp(texto);
}

const codigoSchema = z.object({ codigo: z.string().trim().min(1).max(20) });

/** Los indicadores del catálogo de un producto del DNP, con el principal marcado. Vacío si el código no existe. */
export async function indicadoresProductoDnp(input: z.input<typeof codigoSchema>) {
  await requireUser();
  const { codigo } = codigoSchema.parse(input);
  return (await obtenerProductosDnp([codigo])).get(codigo)?.indicadores ?? [];
}
