import { metadatosDelRecurso } from "@/features/mcp/server/autenticar";

// Se publica en /.well-known/oauth-protected-resource/api/mcp (ver next.config.ts).
export async function GET(req: Request) {
  return Response.json(metadatosDelRecurso(req), { headers: { "Access-Control-Allow-Origin": "*" } });
}
