import { consultaFuente, consultarFuente } from "@/features/biblioteca/server/fuentes-hugo";
import { requireUser } from "@/lib/auth";

export async function GET(request: Request) {
  await requireUser();
  const entrada = consultaFuente.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!entrada.success) return Response.json({ error: "Revisa los datos de la consulta." }, { status: 400 });
  try {
    const textos = await consultarFuente(entrada.data);
    return Response.json({ textos }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "No se pudo consultar la fuente. Revisa los datos o vuelve a intentarlo." }, { status: 502 });
  }
}
