import "server-only";
import { env } from "@/env";

/** Si hay con qué avisarles por correo a quienes administran la app. */
export const hayCorreoAlertas = () => Boolean(env.RESEND_API_KEY && env.CORREO_ALERTAS_REMITENTE && env.adminEmails.length > 0);

/** Le escribe a `ADMIN_EMAILS` con Resend. Lanza si Resend no lo acepta. */
export async function enviarAlerta({ asunto, texto }: { asunto: string; texto: string }): Promise<void> {
  const respuesta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.CORREO_ALERTAS_REMITENTE, to: env.adminEmails, subject: asunto, text: texto }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!respuesta.ok) throw new Error(`Resend no aceptó la alerta (${respuesta.status}): ${(await respuesta.text()).slice(0, 300)}`);
}
