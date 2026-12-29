import type { Certificado } from "@/db/schema";
import { paqueteEnProceso } from "./estados";
import { etapaPropuesta, type EstadoPaquete } from "./preparar";

/** Cómo queda un documento que el equipo confirmó para redactar en Claude: no está en cola y Hugo no lo toca. */
export const ESPERA_A_CLAUDE = "Espera a que lo redacten en Claude.";

/** Lo que se guarda como modelo de un documento que llegó por el conector: el Gestor no sabe cuál usó la persona. */
export const REDACTADO_EN_CLAUDE = "claude-conector";

export const esperaAClaude = (c: Pick<Certificado, "estado" | "error">) => c.estado === "fallido" && c.error === ESPERA_A_CLAUDE;

export const redactadoEnClaude = (c: Pick<Certificado, "estado" | "modelo">) => c.estado === "listo" && c.modelo === REDACTADO_EN_CLAUDE;

/** Por qué el paquete no recibe documentos de Claude ahora, o null si los recibe. Solo entra lo que una persona confirmó. */
export function motivoParaNoRecibir(paquete: EstadoPaquete): string | null {
  if (paqueteEnProceso(paquete)) return "Hugo está trabajando en los certificados de este proyecto. Espera a que termine o detenlo en la carpeta Certificados.";
  switch (etapaPropuesta(paquete)) {
    case "ninguna":
      return "El paquete no tiene una propuesta. Prepárala con prepararCertificados y pide que la confirmen en la carpeta Certificados.";
    case "por_confirmar":
      return "La propuesta espera confirmación. Una persona la revisa y la confirma en la carpeta Certificados de la app, con Redactar en Claude.";
    case "desactualizada":
      return "Cambiaron los datos o las fuentes del proyecto. Hay que preparar otra propuesta y confirmarla en la carpeta Certificados.";
    case "confirmada":
      return null;
  }
}
