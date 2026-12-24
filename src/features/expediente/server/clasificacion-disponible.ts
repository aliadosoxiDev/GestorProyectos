import "server-only";
import { env } from "@/env";

export function clasificacionDisponible() {
  return env.IA_PROVEEDOR === "deepinfra" || env.IA_PROVEEDOR === "local";
}
