import { requireUser } from "@/lib/auth";

export async function UsuarioActual() {
  const usuario = await requireUser();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-slate-600">{usuario.nombre}</span>
      <form action="/auth/signout" method="post">
        <button className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
          Salir
        </button>
      </form>
    </div>
  );
}
