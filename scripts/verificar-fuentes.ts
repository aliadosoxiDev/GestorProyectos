import { revisarFuentesInversion } from "../src/lib/ai/herramientas/inversion-publica";

async function verificar() {
  const fuentes = await revisarFuentesInversion();
  console.table(fuentes);
  if (fuentes.some((f) => f.estado !== "Disponible")) process.exitCode = 1;
}

void verificar();
