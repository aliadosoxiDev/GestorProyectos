import "server-only";
import { INICIO_NOTA_EXTERNA } from "@/features/agentes/domain/nota-externa";
import type { EdicionFase } from "@/db/schema";
import { guardarCambio, entregaGuardada } from "../data/guardar-cambio";
import { comprobarVersion, type Vigencia } from "../data/comprobar-version";
import { z } from "zod";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";

export const versionEsperada = z.number().int().nonnegative();
export const pedidoExplicito = z.literal(true).describe("Solo si la persona pidió este cambio. Si no, presenta la propuesta sin guardar.");
export const cita = z.strictObject({ documento: z.string().trim().min(1), fragmento: z.string().trim().min(1).max(500) });
export const cambioPresupuesto = {
  error:
    "Cambió la versión, el alcance o el expediente, Hugo está armando o la etapa no admite ediciones. Vuelve a leerPresupuesto antes de decidir si falta el cambio.",
};
async function recibo(proyectoId: string, version: number) {
  const avisado = await avisarDatosCambiados(proyectoId).catch(() => false);
  return {
    guardado: true,
    version,
    avisado,
    ...(!avisado && {
      aviso: "Se guardó, pero falló el aviso. El documento técnico puede estar desactualizado. Revísalo en la app antes de aprobarlo. No repitas la escritura.",
    }),
  };
}

export function cambio<T extends { versionEsperada: number }>(id: string, usuario: string, pieza: "modelo" | "presupuesto", datos: T) {
  const identidad = { proyectoId: id, usuarioId: usuario, entrega: [pieza, structuredClone(datos)] };
  const chat = pieza === "modelo" ? "Claude, modelo MGA" : "Claude, presupuesto";
  const repetida = (resultado: "ya_estaba" | "deshecho") => ({
    resultado,
    chat,
    nota: "No se aplicó otra vez. Revisa la versión vigente y el documento técnico en la app.",
  });
  return {
    async previa() {
      const r = await entregaGuardada(identidad);
      return r ? repetida(r) : null;
    },
    async aplicar(edicion: EdicionFase, resumen: string, vigencia: Vigencia) {
      const { resultado } = await guardarCambio({
        ...identidad,
        pieza,
        chat,
        fase: "estructuracion",
        equipo: "Cambio solicitado desde Claude.",
        hugo: INICIO_NOTA_EXTERNA + " " + resumen,
        edicion: [edicion],
        comprobar: comprobarVersion(id, pieza, datos.versionEsperada, vigencia),
      });
      if (resultado === "ya_estaba" || resultado === "deshecho") return repetida(resultado);
      if (resultado === "hugo_contesta") return { error: "Hugo está contestando. Vuelve a leer cuando termine." };
      if (resultado === "cambio")
        return {
          error:
            "Cambió la versión, la etapa, el alcance, el expediente o el armado. Revisa " + (pieza === "modelo" ? "leerModeloMga" : "leerPresupuesto") + ".",
        };
      return { ...(await recibo(id, datos.versionEsperada + 1)), chat, volver: "Usa Deshacer en el chat de Estructuración." };
    },
  };
}
