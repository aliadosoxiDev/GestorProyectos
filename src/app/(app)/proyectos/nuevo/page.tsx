import { FormularioProyecto } from "@/features/proyectos/components/formulario-proyecto";

export const metadata = { title: "Nuevo proyecto" };

export default function NuevoProyectoPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Nuevo proyecto</h1>
      <FormularioProyecto />
    </div>
  );
}
