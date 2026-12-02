import { AsistenteProyecto } from "./asistente-proyecto";

export const metadata = { title: "Nuevo proyecto" };

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-semibold">Nuevo proyecto</h1>
        <AsistenteProyecto />
      </div>
    </div>
  );
}
