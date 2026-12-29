import { MENSAJE_RESPUESTA_CORTADA_FASE } from "@/features/agentes/server/conversar-fase";
import { esSinSaldo, mensajeSinSaldo } from "@/lib/ai/sin-saldo";
import { hayCorreoAlertas } from "@/lib/correo-alertas";

/** Lo que dice Hugo en el chat cuando su turno falló, según el error con que terminó. */
export function textoDeFallo(error: string): string {
  // El corte trae su propio aviso: qué pasó y cómo pedirlo para que quepa.
  if (error === MENSAJE_RESPUESTA_CORTADA_FASE) return MENSAJE_RESPUESTA_CORTADA_FASE;
  if (esSinSaldo(error)) return mensajeSinSaldo(hayCorreoAlertas());
  return "No pude contestar este mensaje. Escríbelo de nuevo.";
}
