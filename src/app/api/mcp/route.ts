import { atenderMcp } from "@/features/mcp/server/servidor";

// Conector de Claude, de solo lectura. No usa la sesión de la app: valida el
// token OAuth de cada llamada. Ver docs/arquitectura/conector-claude.md.
// Claude espera hasta 240 segundos por llamada.
export const maxDuration = 300;

export async function POST(req: Request) {
  return atenderMcp(req);
}

export async function GET(req: Request) {
  return atenderMcp(req);
}

export async function DELETE(req: Request) {
  return atenderMcp(req);
}
