import "server-only";

/** Cómo dicen los proveedores que la cuenta no tiene saldo: DeepInfra, Anthropic y los compatibles con OpenAI. */
const SIN_SALDO = /positive balance|credit balance is too low|insufficient[_ ](?:balance|funds|credits?|quota)/i;

/**
 * Si el modelo no contestó porque la cuenta del proveedor no tiene saldo.
 * Mira el texto y no el tipo del error: Inngest solo conserva el mensaje, y los
 * reintentos del AI SDK lo envuelven sin quitarlo.
 */
export function esSinSaldo(err: unknown): boolean {
  return SIN_SALDO.test(err instanceof Error ? err.message : String(err));
}

/** Lo que ve el equipo. No le pide repetir: el mensaje no tiene nada malo y fallaría igual. */
export function mensajeSinSaldo(avisado: boolean): string {
  return (
    "Hugo está sin servicio en este momento. No es por tu mensaje ni por tus documentos, y repetirlo ahora no ayuda. " +
    (avisado ? "Ya se le avisa a quien administra la app. Vuelve a intentarlo más tarde." : "Avísale a quien administra la app para que lo reactive.")
  );
}
