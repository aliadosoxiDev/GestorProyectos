"use client";

import { useCallback, useEffect, useState } from "react";
import { CANAL_AUTH_DRIVE } from "../canal-drive";
import { TIPO_CARPETA } from "../domain/drive";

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

/** Cuándo vence el token de Drive del usuario, según el último `status`. Null si no hay sesión o no se sabe. */
let sesionVenceEn: number | null = null;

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

/** Consulta si hay token de Drive vigente y guarda cuándo vence. */
async function consultarSesionDrive(): Promise<boolean> {
  try {
    const res = await fetch("/api/google-drive/status");
    const datos = res.ok ? ((await res.json()) as { venceEn?: number }) : null;
    sesionVenceEn = datos?.venceEn ?? null;
  } catch {
    sesionVenceEn = null;
  }
  return sesionVenceEn !== null;
}

/** True si el último `status` dice que el token sigue vigente al menos un minuto más. */
function sesionVigente(): boolean {
  return sesionVenceEn !== null && sesionVenceEn > Date.now() + 60_000;
}

/**
 * Abre la ventana de acceso en blanco. Debe llamarse sin ningún await previo
 * desde el clic: Safari y Firefox bloquean `window.open` si se pierde el gesto.
 */
function abrirPopupAcceso(): Window {
  const ancho = 600;
  const alto = 700;
  const izquierda = Math.max(0, Math.round(window.screen.width / 2 - ancho / 2));
  const arriba = Math.max(0, Math.round(window.screen.height / 2 - alto / 2));
  const popup = window.open("", "google-drive-acceso", `width=${ancho},height=${alto},left=${izquierda},top=${arriba}`);
  if (!popup) throw new Error("El navegador bloqueó la ventana emergente. Habilítala e intenta de nuevo.");
  return popup;
}

/** Tiempo máximo que se espera a que el usuario termine de conectar Drive. */
const ESPERA_MAXIMA_ACCESO = 5 * 60_000;

/**
 * Lleva el popup ya abierto al consentimiento de Google y espera a que el callback avise.
 * Con `compartir`, el permiso que se pide es el completo, para compartir esa carpeta con el gestor.
 * Sin `cambiarCuenta`, Google entra con la última cuenta usada.
 */
async function conectarDrive(popup: Window, { compartir, cambiarCuenta }: { compartir?: string; cambiarCuenta?: boolean } = {}): Promise<void> {
  const parametros = new URLSearchParams({ ...(compartir ? { compartir } : {}), ...(cambiarCuenta ? { cambiarCuenta: "1" } : {}) });
  try {
    const res = await fetch(`/api/google-drive/url?${parametros}`);
    if (!res.ok) throw new Error("No se pudo iniciar la conexión con Google Drive.");
    const { url } = (await res.json()) as { url: string };
    popup.location.href = url;
  } catch (err) {
    popup.close();
    throw err;
  }

  return new Promise((resolve, reject) => {
    let resuelto = false;
    let revisando = false;
    let canal: BroadcastChannel | null = null;

    function terminar(resultado: { ok: true } | { ok: false; error: string }) {
      if (resuelto) return;
      resuelto = true;
      clearInterval(temporizador);
      clearTimeout(limite);
      window.removeEventListener("message", alRecibirMensaje);
      canal?.close();
      if (resultado.ok) resolve();
      else reject(new Error(resultado.error));
    }

    function procesarMensaje(datos: unknown) {
      const { type: tipo, error } = (datos ?? {}) as { type?: string; error?: string };
      if (tipo === "GOOGLE_DRIVE_AUTH_SUCCESS") terminar({ ok: true });
      else if (tipo === "GOOGLE_DRIVE_AUTH_ERROR") terminar({ ok: false, error: error ?? "No se pudo conectar con Google Drive." });
    }

    const alRecibirMensaje = (evento: MessageEvent) => {
      if (evento.origin !== window.location.origin) return;
      procesarMensaje(evento.data);
    };

    try {
      canal = new BroadcastChannel(CANAL_AUTH_DRIVE);
      canal.onmessage = (evento) => procesarMensaje(evento.data);
    } catch {
      canal = null;
    }
    window.addEventListener("message", alRecibirMensaje);

    // accounts.google.com envía Cross-Origin-Opener-Policy: mientras el popup
    // está allí, `popup.closed` puede dar true aunque siga abierto. Solo se da
    // por cerrado cuando además esta pestaña recuperó el foco. Si era un falso
    // cierre y el usuario termina después, el canal que escucha el hook lo nota.
    const temporizador = setInterval(() => {
      if (resuelto || revisando || !popup.closed || !document.hasFocus()) return;
      revisando = true;
      void consultarSesionDrive().then((ok) => {
        revisando = false;
        terminar(ok && !compartir ? { ok: true } : { ok: false, error: "Se cerró la ventana de acceso a Google Drive." });
      });
    }, 1000);

    const limite = setTimeout(
      () => terminar({ ok: false, error: "Se agotó el tiempo para conectar Google Drive. Intenta de nuevo." }),
      ESPERA_MAXIMA_ACCESO,
    );
  });
}

async function abrirSelectorCarpeta(): Promise<CarpetaElegida | null> {
  const res = await fetch("/api/google-drive/token");
  if (res.status === 401) {
    sesionVenceEn = null;
    throw new Error("La conexión con Google Drive venció. Intenta de nuevo.");
  }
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
 *
 * `elegirCarpeta` debe llamarse directo desde el clic, sin awaits antes.
 */
export function useGoogleDrivePicker(habilitado: boolean) {
  const [abriendoPicker, setAbriendoPicker] = useState(false);
  const [dandoAcceso, setDandoAcceso] = useState(false);
  const [errorPicker, setErrorPicker] = useState<string | null>(null);

  // Se precargan el script y el estado de la sesión para que el clic no
  // tenga que esperar nada antes de decidir si abre la ventana de acceso.
  // Sin Picker configurado no se carga nada de Google.
  useEffect(() => {
    if (!habilitado) return;
    cargarApiPicker().catch(() => {});
    void consultarSesionDrive();

    // Si la espera se dio por perdida (falso cierre por la COOP) y el usuario
    // termina de conectar después, se guarda la sesión y se borra el error:
    // el siguiente clic abre el selector sin pedir acceso otra vez.
    let canal: BroadcastChannel | null = null;
    try {
      canal = new BroadcastChannel(CANAL_AUTH_DRIVE);
      canal.onmessage = (evento) => {
        if ((evento.data as { type?: string } | null)?.type !== "GOOGLE_DRIVE_AUTH_SUCCESS") return;
        void consultarSesionDrive().then((ok) => {
          if (ok) setErrorPicker(null);
        });
      };
    } catch {
      canal = null;
    }
    return () => canal?.close();
  }, [habilitado]);

  const elegirCarpeta = useCallback(async (opciones?: { cambiarCuenta?: boolean }): Promise<CarpetaElegida | null> => {
    setErrorPicker(null);
    setAbriendoPicker(true);
    let popup: Window | null = null;
    try {
      if (opciones?.cambiarCuenta || !sesionVigente()) {
        popup = abrirPopupAcceso();
        await conectarDrive(popup, { cambiarCuenta: opciones?.cambiarCuenta });
        await consultarSesionDrive();
      }
      await cargarApiPicker();
      return await abrirSelectorCarpeta();
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setErrorPicker(err instanceof Error ? err.message : "No se pudo abrir el selector de Google Drive.");
      return null;
    } finally {
      setAbriendoPicker(false);
    }
  }, []);

  /** Pide a Google el permiso completo y comparte la carpeta con el gestor. También va directo desde el clic. */
  const darAcceso = useCallback(async (enlace: string): Promise<boolean> => {
    setErrorPicker(null);
    setDandoAcceso(true);
    let popup: Window | null = null;
    try {
      popup = abrirPopupAcceso();
      await conectarDrive(popup, { compartir: enlace });
      return true;
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setErrorPicker(err instanceof Error ? err.message : "No se pudo dar acceso a la carpeta.");
      return false;
    } finally {
      setDandoAcceso(false);
    }
  }, []);

  const limpiarErrorPicker = useCallback(() => setErrorPicker(null), []);

  return { elegirCarpeta, darAcceso, dandoAcceso, abriendoPicker, errorPicker, limpiarErrorPicker };
}
