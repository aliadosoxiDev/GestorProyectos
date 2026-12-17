import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type EdicionFase, type MensajeFase } from "@/db/schema";
import { NOTA_EDICION_NO_GUARDADA } from "../domain/edicion";
import { datosDeMensajeFase, esperaRespuesta } from "../mensajes";
import { cambiarEnSitio } from "./cambiar-en-sitio";

/**
 * Suma un mensaje a un hilo de fase. El hilo queda bloqueado mientras tanto,
 * así cada mensaje del equipo tiene su respuesta aunque dos personas escriban
 * a la vez.
 *
 * Uno del equipo solo entra si Hugo no está contestando otro en ese hilo. Una
 * respuesta de Hugo con `respondeA` solo entra si ese sigue siendo el último
 * mensaje del hilo: si el equipo la detuvo o escribió otra cosa, se descarta.
 *
 * Si la respuesta trae cambios en su sitio (`edicion`), se aplican en la misma
 * transacción: una respuesta descartada no deja nada cambiado. El mensaje
 * guarda solo los que se aplicaron y avisa si alguno no se pudo.
 */
export async function agregarMensajeFase(mensaje: MensajeFase): Promise<"agregado" | "descartado"> {
  return db.transaction(async (tx) => {
    const [hilo] = await tx.select({ id: hilos.id }).from(hilos).where(eq(hilos.id, mensaje.hiloId)).for("update");
    if (!hilo) return "descartado";

    const [ultimo] = await tx
      .select({ id: mensajesFase.id, de: mensajesFase.de, en: mensajesFase.createdAt })
      .from(mensajesFase)
      .where(eq(mensajesFase.hiloId, mensaje.hiloId))
      .orderBy(desc(mensajesFase.createdAt), desc(mensajesFase.id))
      .limit(1);

    if (mensaje.de === "equipo") {
      if (esperaRespuesta(ultimo)) return "descartado";
    } else if (mensaje.respondeA && ultimo?.id !== mensaje.respondeA) {
      return "descartado";
    }

    const aplicadas: EdicionFase[] = [];
    for (const edicion of mensaje.edicion ?? []) {
      const aplicada = await cambiarEnSitio(tx, edicion, "despues");
      if (aplicada) aplicadas.push(aplicada);
    }
    const cuenta = (es: EdicionFase[]) => es.reduce((n, e) => n + (e.tipo === "presupuesto" ? e.cifras.length : 1), 0);
    const faltaron = cuenta(mensaje.edicion ?? []) > cuenta(aplicadas);
    const guardado: MensajeFase = {
      ...mensaje,
      texto: faltaron ? `${mensaje.texto}\n\n${NOTA_EDICION_NO_GUARDADA}` : mensaje.texto,
      edicion: aplicadas.length > 0 ? aplicadas : undefined,
    };

    const en = new Date(mensaje.en);
    await tx.insert(mensajesFase).values({
      id: mensaje.id,
      hiloId: mensaje.hiloId,
      de: mensaje.de,
      respondeA: mensaje.respondeA,
      texto: guardado.texto,
      autor: mensaje.autor,
      datos: datosDeMensajeFase(guardado),
      createdAt: en,
    });
    await tx.update(hilos).set({ updatedAt: en }).where(eq(hilos.id, mensaje.hiloId));
    return "agregado";
  });
}
