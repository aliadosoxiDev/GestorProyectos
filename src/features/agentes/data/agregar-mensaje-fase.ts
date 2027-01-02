import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type EdicionFase, type MensajeFase } from "@/db/schema";
import { ultimoMensajeDeHilo } from "@/features/conversaciones/data/ultimo-mensaje-hilo";
import { NOTA_EDICION_NO_GUARDADA } from "../domain/edicion";
import { datosDeMensajeFase, esperaRespuesta } from "../mensajes";
import { cambiarEnSitio } from "./cambiar-en-sitio";
import { enviarAdjuntos } from "./enviar-adjuntos";
import { guardarIdeaDelTurno, type IdeaDelTurno } from "./guardar-idea-del-turno";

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
 * Una respuesta queda sobre la misma versión de la idea y en la misma etapa que
 * el mensaje que contesta, también si es un aviso de que no se pudo. Lo que deja
 * en la idea (la ficha, el dictamen, el informe y las cuentas) va en `idea`.
 * Los archivos que envía el equipo van en `adjuntos`: o entran con el mensaje, o no entra ninguno.
 */
export async function agregarMensajeFase(mensaje: MensajeFase, idea?: IdeaDelTurno, adjuntos?: { proyectoId: string; ids: readonly string[] }): Promise<"agregado" | "descartado"> {
  return db.transaction(async (tx) => {
    const [hilo] = await tx.select({ id: hilos.id }).from(hilos).where(eq(hilos.id, mensaje.hiloId)).for("update");
    if (!hilo) return "descartado";

    const ultimo = await ultimoMensajeDeHilo(tx, mensaje.hiloId);

    if (mensaje.de === "equipo") {
      if (esperaRespuesta(ultimo)) return "descartado";
    } else if (mensaje.respondeA && ultimo?.id !== mensaje.respondeA) {
      return "descartado";
    }

    const [contestado] = mensaje.respondeA
      ? await tx.select({ ideacionId: mensajesFase.ideacionId, datos: mensajesFase.datos }).from(mensajesFase).where(eq(mensajesFase.id, mensaje.respondeA))
      : [];
    const etapa = mensaje.etapa ?? contestado?.datos.etapa;

    const fichaGuardada = idea ? await guardarIdeaDelTurno(tx, idea) : false;
    const aplicadas: EdicionFase[] = [];
    for (const edicion of mensaje.edicion ?? []) {
      const aplicada = edicion.tipo === "idea" ? (fichaGuardada ? edicion : null) : await cambiarEnSitio(tx, edicion, "despues");
      if (aplicada) aplicadas.push(aplicada);
    }
    const cuenta = (es: EdicionFase[]) => es.reduce((n, e) => n + (e.tipo === "presupuesto" ? e.cifras.length : 1), 0);
    const faltaron = cuenta(mensaje.edicion ?? []) > cuenta(aplicadas);
    const guardado: MensajeFase = {
      ...mensaje,
      texto: faltaron ? `${mensaje.texto}\n\n${NOTA_EDICION_NO_GUARDADA}` : mensaje.texto,
      edicion: aplicadas.length > 0 ? aplicadas : undefined,
      ...(etapa ? { etapa } : {}),
    };

    const en = new Date(mensaje.en);
    await tx.insert(mensajesFase).values({
      id: mensaje.id,
      hiloId: mensaje.hiloId,
      ideacionId: mensaje.ideacionId ?? contestado?.ideacionId ?? null,
      de: mensaje.de,
      respondeA: mensaje.respondeA,
      texto: guardado.texto,
      autor: mensaje.autor,
      datos: datosDeMensajeFase(guardado),
      createdAt: en,
    });
    if (adjuntos && mensaje.autor) await enviarAdjuntos(tx, { ...adjuntos, hiloId: mensaje.hiloId, mensajeId: mensaje.id, autor: mensaje.autor });
    await tx.update(hilos).set({ updatedAt: en }).where(eq(hilos.id, mensaje.hiloId));
    return "agregado";
  });
}
