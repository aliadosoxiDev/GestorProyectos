"use client";

import { useEffect, useRef, useState } from "react";
import { AtSign, FilePenLine, FolderInput, MessageSquare, Paperclip } from "lucide-react";
import type { PromptBarAdjunto, PromptBarFuente } from "@/components/ui/prompt-bar";
import { empaquetarCapas } from "@/features/expediente/components/empaquetar-capas";
import { huellaArchivo, subirAlExpediente, validarArchivo } from "@/features/expediente/components/subir-al-expediente";
import { ACEPTA_DOCUMENTOS } from "@/features/expediente/domain/archivos-admitidos";
import { esDeSistema } from "@/features/expediente/domain/archivos-ignorados";
import { subirConUrlFirmada } from "@/lib/subir-archivo";
import { IconoDrive } from "@/features/expediente/components/icono-drive";
import { useGoogleDrivePicker } from "@/features/expediente/hooks/use-google-drive-picker";
import { prepararAdjunto, registrarAdjunto } from "../actions";
import { MAX_ADJUNTOS_MENSAJE } from "../domain/adjuntos";
import { reducirImagen } from "./reducir-imagen";

/** A dónde va un archivo que se sube desde el compositor: solo a la conversación, o al expediente como soporte. */
type Destino = "chat" | "expediente";

const FUENTE_CHAT: PromptBarFuente = {
  key: "chat",
  name: "Archivo para este chat",
  description: "Hugo lo lee y no entra al expediente",
  icon: Paperclip,
  attach: true,
};
const FUENTE_DRIVE: PromptBarFuente = {
  key: "drive",
  name: "Traer de Drive",
  description: "Una copia para este chat",
  icon: <IconoDrive className="size-4" />,
  attach: true,
};
const FUENTE_EXPEDIENTE: PromptBarFuente = {
  key: "expediente",
  name: "Agregar al expediente",
  description: "Queda como soporte del proyecto",
  icon: FolderInput,
  attach: true,
};
const FUENTE_DOCUMENTO: PromptBarFuente = {
  key: "documento",
  name: "Documento del expediente",
  description: "Señala uno que ya está, también con @",
  icon: AtSign,
  mention: true,
};

const FUENTE_COMANDOS: PromptBarFuente = {
  key: "comandos",
  name: "Crear documento",
  description: "Ficha, carta, acta o Excel, también con /",
  icon: FilePenLine,
  command: true,
};

/** Lo que ofrece el +. Mientras Hugo espera respuestas a sus preguntas solo sirve el expediente: el ideador no lee los chats. */
export const fuentesDelCompositor = ({ conChat, conDrive, conDocumentos }: { conChat: boolean; conDrive: boolean; conDocumentos: boolean }): PromptBarFuente[] => [
  ...(conChat ? [FUENTE_CHAT] : []),
  ...(conChat && conDrive ? [FUENTE_DRIVE] : []),
  ...(conDocumentos ? [FUENTE_DOCUMENTO] : []),
  FUENTE_EXPEDIENTE,
  ...(conChat ? [FUENTE_COMANDOS] : []),
];

/** Un archivo ya subido, a la espera del mensaje. */
export type AdjuntoCompositor = PromptBarAdjunto & { destino: Destino };

/** El mensaje con lo que se agregó al expediente, para que Hugo sepa qué usar. */
export function conAgregados(texto: string, adjuntos: readonly AdjuntoCompositor[]): string {
  const nombres = adjuntos.filter((a) => a.destino === "expediente").map((a) => a.name);
  if (nombres.length === 0) return texto;
  const lista = `Adjunté al expediente: ${nombres.join(", ")}.`;
  return texto.trim() ? `${texto.trim()}\n\n${lista}` : lista;
}

async function subirAlChat(proyectoId: string, original: File, driveId: string | null = null): Promise<AdjuntoCompositor> {
  const archivo = await reducirImagen(original);
  const { data: datos, error } = validarArchivo(proyectoId, archivo);
  if (!datos) throw new Error(error.issues[0].message);
  const [sha256, preparada] = await Promise.all([huellaArchivo(archivo).catch(() => null), prepararAdjunto(datos)]);
  await subirConUrlFirmada(preparada, archivo);
  const { id, enExpediente } = await registrarAdjunto({ ...datos, storagePath: preparada.storagePath, sha256, driveId });
  const title = enExpediente ? `${datos.nombre}, en el expediente como ${enExpediente}` : `${datos.nombre}, solo para este chat`;
  return { key: id, name: datos.nombre, icon: MessageSquare, title, destino: "chat" };
}

async function subirComoSoporte(proyectoId: string, archivo: File): Promise<AdjuntoCompositor> {
  const subida = await subirAlExpediente(proyectoId, archivo);
  // Lo que ya estaba se nombra con el nombre que tiene en el expediente.
  const nombre = subida.estado === "duplicado" ? subida.de : subida.nombre;
  return { key: `expediente:${nombre}`, name: nombre, icon: FolderInput, title: `${nombre}, en el expediente`, destino: "expediente" };
}

/**
 * Los archivos del compositor de Hugo: los que se eligen con el + y los que se
 * pegan. Cada uno se sube apenas se elige y espera al mensaje en `adjuntos`.
 */
export function useAdjuntos(proyectoId: string, alFallar: (mensaje: string) => void, conDrive: boolean) {
  const entradaRef = useRef<HTMLInputElement>(null);
  const destinoRef = useRef<Destino>("chat");
  const ocupado = useRef(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [adjuntos, setAdjuntos] = useState<AdjuntoCompositor[]>([]);
  const cuantosEnChat = useRef(0);
  // El selector de Google se carga cuando alguien se acerca al compositor, no en cada proyecto que se abre.
  const [cercaDeDrive, setCercaDeDrive] = useState(false);
  const { elegirArchivos, abriendoPicker, errorPicker, limpiarErrorPicker } = useGoogleDrivePicker(conDrive && cercaDeDrive);
  useEffect(() => {
    cuantosEnChat.current = adjuntos.filter((a) => a.destino === "chat").length;
  }, [adjuntos]);

  const subir = async (seleccion: File[], destino: Destino, driveIds?: ReadonlyMap<File, string>) => {
    const elegidos = seleccion.filter((a) => !esDeSistema(a.name));
    if (elegidos.length === 0 || ocupado.current) return;
    ocupado.current = true;
    try {
      const { archivos, fallos } = await empaquetarCapas(elegidos);
      const caben = destino === "chat" ? Math.max(0, MAX_ADJUNTOS_MENSAJE - cuantosEnChat.current) : archivos.length;
      if (archivos.length > caben) fallos.push(`${archivos.length - caben} de los archivos: máximo ${MAX_ADJUNTOS_MENSAJE} por mensaje`);
      const porSubir = archivos.slice(0, caben);
      for (const [i, archivo] of porSubir.entries()) {
        setSubiendo(porSubir.length > 1 ? `Subiendo ${i + 1} de ${porSubir.length}: ${archivo.name}` : `Subiendo ${archivo.name}`);
        try {
          const nuevo = destino === "chat" ? await subirAlChat(proyectoId, archivo, driveIds?.get(archivo)) : await subirComoSoporte(proyectoId, archivo);
          setAdjuntos((previos) => [...previos.filter((a) => a.key !== nuevo.key), nuevo]);
        } catch (e) {
          fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
        }
      }
      if (fallos.length) alFallar(`No se pudo adjuntar ${fallos.join(". ")}`);
    } finally {
      ocupado.current = false;
      setSubiendo(null);
    }
  };

  /** Va directo desde el clic: con una espera antes, el navegador bloquea la ventana de acceso de Google. */
  const traerDeDrive = async () => {
    if (ocupado.current || abriendoPicker) return;
    const caben = MAX_ADJUNTOS_MENSAJE - cuantosEnChat.current;
    if (caben <= 0) return alFallar(`Máximo ${MAX_ADJUNTOS_MENSAJE} archivos por mensaje`);
    const traidos = await elegirArchivos(caben);
    await subir(traidos.map((t) => t.archivo), "chat", new Map(traidos.map((t) => [t.archivo, t.driveId])));
  };

  const entrada = (
    <input
      ref={entradaRef}
      type="file"
      multiple
      hidden
      accept={ACEPTA_DOCUMENTOS}
      onChange={(e) => {
        const archivos = Array.from(e.target.files ?? []);
        e.target.value = "";
        void subir(archivos, destinoRef.current);
      }}
    />
  );

  return {
    entrada,
    subiendo: subiendo ?? (abriendoPicker ? "Trayendo de Drive" : null),
    adjuntos,
    /** Lo que falló al abrir Drive o al traer un archivo. */
    errorDrive: errorPicker,
    limpiarErrorDrive: limpiarErrorPicker,
    /** Alguien se acercó al compositor: deja listo el selector de Google. */
    alAcercarse: () => setCercaDeDrive(true),
    /** Abre el selector de archivos para la fuente elegida en el +. */
    elegir: (fuente: string) => {
      if (fuente === FUENTE_DRIVE.key) return void traerDeDrive();
      destinoRef.current = fuente === FUENTE_EXPEDIENTE.key ? "expediente" : "chat";
      entradaRef.current?.click();
    },
    /** Lo pegado es casi siempre una captura: va solo al chat. */
    pegar: (archivos: File[]) => void subir(archivos, "chat"),
    quitar: (key: string) => setAdjuntos((previos) => previos.filter((a) => a.key !== key)),
    /** Saca los que se enviaron. Si el envío falla, `devolver` los pone otra vez. */
    sacar: (enviados: readonly AdjuntoCompositor[]) => setAdjuntos((previos) => previos.filter((a) => !enviados.includes(a))),
    devolver: (enviados: readonly AdjuntoCompositor[]) => setAdjuntos((previos) => [...enviados, ...previos]),
  };
}
