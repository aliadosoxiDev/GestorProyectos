import { respuestaExtension } from "@/features/cargue-mga/server/paquete-extension";
import { requireUser } from "@/lib/auth";

/** La extensión de Chrome para instalarla desde /extension-mga. */
export async function GET() {
  await requireUser();
  return respuestaExtension();
}
