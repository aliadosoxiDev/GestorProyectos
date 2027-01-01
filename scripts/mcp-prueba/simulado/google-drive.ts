import { mundo } from "./mundo";

export * from "@/features/expediente/server/google-drive";
export const listarArchivosCarpeta = async (carpetaId: string) => mundo.carpetas.get(carpetaId)!.archivos;
