/** Identidad simulada. Solo la carga el montaje de la prueba, que escucha en 127.0.0.1: la app usa la suya. */
import { mundo } from "./mundo";

export const autenticar = async () => ({ token: "prueba", clientId: "prueba", scopes: [], extra: { usuarioId: mundo.usuarioId } });
