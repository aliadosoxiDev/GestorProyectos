import { esSinSaldo } from "@/lib/ai/sin-saldo";
import { enviarAlerta, hayCorreoAlertas } from "@/lib/correo-alertas";
import { inngest } from "../client";
import { iaSinSaldo } from "../events";

/**
 * Mira todo flujo que falla, del chat a los certificados, y avisa si fue por
 * saldo. Va aparte del correo para que los demás fallos no gasten su límite.
 */
export const vigilarSinSaldoFn = inngest.createFunction(
  { id: "vigilar-sin-saldo", triggers: [{ event: "inngest/function.failed" }], retries: 2 },
  async ({ event, step }) => {
    const { error, function_id: funcion } = event.data as { error?: { message?: string }; function_id?: string };
    if (!esSinSaldo(error?.message ?? "")) return { sinSaldo: false };
    await step.sendEvent("avisar", iaSinSaldo.create({ origen: funcion ?? "desconocido" }));
    return { sinSaldo: true };
  },
);

/** Un solo correo cada seis horas, aunque fallen muchos turnos. */
export const avisarSinSaldoFn = inngest.createFunction(
  { id: "avisar-sin-saldo", triggers: [iaSinSaldo], rateLimit: { limit: 1, period: "6h" }, retries: 3 },
  async ({ event, step }) => {
    if (!hayCorreoAlertas()) {
      console.error("avisar-sin-saldo: el proveedor de IA no tiene saldo y no hay correo de alertas configurado");
      return { enviado: false };
    }
    await step.run("enviar-correo", () =>
      enviarAlerta({
        asunto: "Hugo está sin servicio: falta saldo en el proveedor de IA",
        texto:
          "El proveedor de IA rechazó una llamada porque la cuenta no tiene saldo. Hugo no puede contestar hasta que se recargue.\n\n" +
          "Con DeepInfra: entra a deepinfra.com, recarga en Billing y revisa si puedes activar la recarga automática.\n\n" +
          `Falló en: ${event.data.origen}.\n` +
          "Si sigue sin saldo, el próximo correo sale en seis horas o más.",
      }),
    );
    return { enviado: true };
  },
);
