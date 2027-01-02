import { DownloadIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DatoParaCopiar } from "@/components/ui/dato-para-copiar";
import { Paso, Pasos } from "@/components/ui/pasos";

function Descargar({ version }: { version: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {/* Es un archivo de una ruta con sesión, no una página: `Link` intentaría abrirla. */}
      <a href="/api/cargue-mga/extension" download className={buttonVariants()}>
        <DownloadIcon aria-hidden />
        Descargar la extensión
      </a>
      <span className="text-xs text-slate-500 dark:text-slate-400">Versión {version}</span>
    </div>
  );
}

/** Cómo instalar la extensión que llena la MGA Web, desde la carpeta que descarga la app. */
export function PasosInstalar({ version }: { version: string }) {
  return (
    <Pasos>
      <Paso numero={1} titulo="Descarga la extensión" texto="Llega en un archivo comprimido.">
        <Descargar version={version} />
      </Paso>
      <Paso numero={2} titulo="Descomprímela en un lugar fijo" texto="Por ejemplo, en Documentos. Queda una carpeta llamada Hugo para la MGA. No la borres ni la muevas, porque Chrome la usa desde ahí." />
      <Paso numero={3} titulo="Abre las extensiones de Chrome" texto="Pega esta dirección en una pestaña nueva y activa el Modo de desarrollador, arriba a la derecha. Déjalo activo: si lo apagas, Chrome desactiva la extensión.">
        <DatoParaCopiar nombre="la dirección" valor="chrome://extensions" />
      </Paso>
      <Paso numero={4} titulo="Carga la carpeta" texto="Pulsa Cargar descomprimida y elige la carpeta Hugo para la MGA. Si tu Chrome está en inglés, el botón dice Load unpacked." />
      <Paso numero={5} titulo="Ábrela en la MGA" texto="Pulsa el ícono de Hugo al lado de la barra de direcciones. Si no lo ves, búscalo en la pieza de rompecabezas y fíjalo." />
    </Pasos>
  );
}

/** Chrome no actualiza solo una extensión cargada desde una carpeta. */
export function PasosActualizar() {
  return (
    <Pasos>
      <Paso numero={1} titulo="Borra la carpeta anterior" texto="La que se llama Hugo para la MGA. Lo que la extensión recuerda no se pierde." />
      <Paso numero={2} titulo="Descarga la nueva y descomprímela en el mismo lugar" texto="Debe quedar con el mismo nombre." />
      <Paso numero={3} titulo="Pulsa Ya la reemplacé" texto="El botón está en el aviso de la extensión. Después recarga la página de la MGA." />
    </Pasos>
  );
}
