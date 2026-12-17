"use client";

import { useCallback, useState } from "react";
import { TIPO_CARPETA } from "../drive";

type CarpetaElegida = { id: string; nombre: string };

interface GooglePickerDoc {
  id: string;
  name: string;
}

interface GooglePickerCallbackData {
  action: string;
  docs?: GooglePickerDoc[];
}

interface GooglePickerDocsView {
  setIncludeFolders: (include: boolean) => GooglePickerDocsView;
  setSelectFolderEnabled: (enabled: boolean) => GooglePickerDocsView;
  setEnableDrives: (enabled: boolean) => GooglePickerDocsView;
  setMimeTypes: (mimeTypes: string) => GooglePickerDocsView;
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GooglePickerBuilder {
  addView: (view: GooglePickerDocsView) => GooglePickerBuilder;
  enableFeature: (feature: unknown) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setDeveloperKey: (key: string) => GooglePickerBuilder;
  setAppId: (appId: string) => GooglePickerBuilder;
  setLocale: (locale: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  setCallback: (callback: (data: GooglePickerCallbackData) => void) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

interface GoogleGlobal {
  picker: {
    DocsView: new (viewId: unknown) => GooglePickerDocsView;
    ViewId: { FOLDERS: unknown };
    Feature: { SUPPORT_DRIVES: unknown };
    Action: { PICKED: string; CANCEL: string };
    PickerBuilder: new () => GooglePickerBuilder;
  };
}

interface GapiGlobal {
  load: (api: string, callback: () => void) => void;
}

declare global {
  interface Window {
    google?: GoogleGlobal;
    gapi?: GapiGlobal;
  }
}

const CANAL_AUTH = "hugo-drive-auth";

let promesaScriptPicker: Promise<void> | null = null;

function cargarApiPicker(): Promise<void> {
  if (promesaScriptPicker) return promesaScriptPicker;
  promesaScriptPicker = new Promise((resolve, reject) => {
    if (window.google?.picker) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onload = () => {
      if (!window.gapi) {
        promesaScriptPicker = null;
        reject(new Error("No se pudo inicializar el selector de Google Drive."));
        return;
      }
      window.gapi.load("picker", () => resolve());
    };
    script.onerror = () => {
      promesaScriptPicker = null;
      reject(new Error("No se pudo cargar el selector de Google Drive."));
    };
    document.body.appendChild(script);
  });
  return promesaScriptPicker;
}

async function tieneSesionDrive(): Promise<boolean> {
  try {
    const res = await fetch("/api/google-drive/status");
    return res.ok;
  } catch {
    return false;
  }
}

async function conectarDrive(): Promise<void> {
  // El popup se abre antes del fetch: Safari solo permite window.open cerca
  // del clic del usuario y cualquier await previo puede bloquearlo.
  const ancho = 600;
  const alto = 700;
  const izquierda = Math.max(0, Math.round(window.screen.width / 2 - ancho / 2));
  const arriba = Math.max(0, Math.round(window.screen.height / 2 - alto / 2));
  const popup = window.open(
    "",
    "Google Drive",
    `width=${ancho},height=${alto},left=${izquierda},top=${arriba}`,
  );
  if (!popup) {
    throw new Error("El navegador bloqueó la ventana emergente. Habilítala e intenta de nuevo.");
  }

  let url: string;
  try {
    const res = await fetch("/api/google-drive/url");
    if (!res.ok) throw new Error("No se pudo iniciar la conexión con Google Drive.");
    ({ url } = (await res.json()) as { url: string });
  } catch (err) {
    popup.close();
    throw err;
  }
  popup.location.href = url;

  return new Promise((resolve, reject) => {
    let resuelto = false;
    let canal: BroadcastChannel | null = null;

    function limpiar() {
      clearInterval(temporizador);
      window.removeEventListener("message", alRecibirMensaje);
      canal?.close();
    }

    function terminar(resultado: { ok: true } | { ok: false; error: string }) {
      if (resuelto) return;
      resuelto = true;
      limpiar();
      if (resultado.ok) resolve();
      else reject(new Error(resultado.error));
    }

    function procesarMensaje(datos: unknown) {
      const tipo = (datos as { type?: string } | null)?.type;
      if (tipo === "GOOGLE_DRIVE_AUTH_SUCCESS") {
        terminar({ ok: true });
      } else if (tipo === "GOOGLE_DRIVE_AUTH_ERROR") {
        terminar({ ok: false, error: "No se pudo conectar con Google Drive." });
      }
    }

    const alRecibirMensaje = (evento: MessageEvent) => {
      if (evento.origin !== window.location.origin) return;
      procesarMensaje(evento.data);
    };

    try {
      canal = new BroadcastChannel(CANAL_AUTH);
      canal.onmessage = (evento) => procesarMensaje(evento.data);
    } catch {
      canal = null;
    }

    const temporizador = setInterval(() => {
      if (!popup.closed || resuelto) return;
      clearInterval(temporizador);
      void tieneSesionDrive().then((ok) =>
        terminar(ok ? { ok: true } : { ok: false, error: "Se cerró la ventana de acceso a Google Drive." }),
      );
    }, 500);

    window.addEventListener("message", alRecibirMensaje);
  });
}

async function abrirSelectorCarpeta(): Promise<CarpetaElegida | null> {
  const res = await fetch("/api/google-drive/token");
  if (!res.ok) throw new Error("No se pudo obtener acceso al selector de Google Drive.");
  const { accessToken, appId, pickerApiKey } = (await res.json()) as {
    accessToken: string;
    appId: string;
    pickerApiKey: string;
  };
  if (!pickerApiKey) throw new Error("Falta configurar la llave del selector de Google Drive.");

  const google = window.google;
  if (!google?.picker) throw new Error("El selector de Google Drive no está disponible.");

  const vistaCarpetas = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true)
    .setMimeTypes(TIPO_CARPETA);

  const vistaUnidades = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true)
    .setEnableDrives(true)
    .setMimeTypes(TIPO_CARPETA);

  return new Promise((resolve) => {
    const picker = new google.picker.PickerBuilder()
      .addView(vistaCarpetas)
      .addView(vistaUnidades)
      .enableFeature(google.picker.Feature.SUPPORT_DRIVES)
      .setOAuthToken(accessToken)
      .setDeveloperKey(pickerApiKey)
      .setAppId(appId)
      .setLocale("es")
      .setTitle("Elige la carpeta del expediente")
      .setCallback((datos) => {
        if (datos.action === google.picker.Action.PICKED) {
          const doc = datos.docs?.[0];
          resolve(doc ? { id: doc.id, nombre: doc.name } : null);
        } else if (datos.action === google.picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

/**
 * Abre el Google Picker para elegir una carpeta de Google Drive (incluidas
 * unidades compartidas). Si el usuario aún no autorizó el selector, abre el
 * popup de Google OAuth con alcance `drive.file`.
 */
export function useGoogleDrivePicker() {
  const [abriendoPicker, setAbriendoPicker] = useState(false);
  const [errorPicker, setErrorPicker] = useState<string | null>(null);

  const elegirCarpeta = useCallback(async (opciones?: { cambiarCuenta?: boolean }): Promise<CarpetaElegida | null> => {
    setErrorPicker(null);
    setAbriendoPicker(true);
    try {
      await cargarApiPicker();
      if (opciones?.cambiarCuenta) {
        await fetch("/api/google-drive/logout", { method: "POST" });
        await conectarDrive();
      } else if (!(await tieneSesionDrive())) {
        await conectarDrive();
      }
      return await abrirSelectorCarpeta();
    } catch (err) {
      setErrorPicker(err instanceof Error ? err.message : "No se pudo abrir el selector de Google Drive.");
      return null;
    } finally {
      setAbriendoPicker(false);
    }
  }, []);

  const limpiarErrorPicker = useCallback(() => setErrorPicker(null), []);

  return { elegirCarpeta, abriendoPicker, errorPicker, limpiarErrorPicker };
}
