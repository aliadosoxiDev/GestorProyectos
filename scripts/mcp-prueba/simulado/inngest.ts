/** Inngest sin red: anota lo que se pide. La copia de Drive sí ocurre, unos segundos después. */
import { Inngest } from "inngest";
import { mundo } from "./mundo";

const ESPERA_COPIA_MS = 8_000;

type Evento = { name: string; data: unknown };
const enviar = async (pedido: Evento | Evento[]) => {
  const eventos = [pedido].flat();
  mundo.eventos.push(...eventos.map(({ name, data }) => ({ name, data })));
  for (const e of eventos.filter((x) => x.name.includes("drive"))) {
    const { proyectoId } = e.data as { proyectoId: string };
    setTimeout(() => void mundo.carpetas.get(`carpeta-${proyectoId}`)?.copiar().catch((err) => console.error("copia de Drive:", err)), ESPERA_COPIA_MS);
  }
  return { ids: eventos.map(() => crypto.randomUUID()) };
};
export const inngest = Object.assign(new Inngest({ id: "prueba", isDev: true }), { send: enviar });
