import { afterEach, describe, expect, it, vi } from "vitest";

const envMock = {
  GOOGLE_DRIVE_CLIENT_ID: "1234567890-abc.apps.googleusercontent.com",
  GOOGLE_DRIVE_CLIENT_SECRET: "secreto-oauth",
  GOOGLE_PICKER_API_KEY: "llave-picker",
  GOOGLE_DRIVE_REDIRECT_URI: undefined as string | undefined,
};

let cookieTokenValor: string | undefined;
let cookieCuentaValor: string | undefined;

vi.mock("@/env", () => ({ env: envMock }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (nombre: string) => {
      const value = { hugo_drive_oauth: cookieTokenValor, hugo_drive_cuenta: cookieCuentaValor }[nombre];
      return value ? { value } : undefined;
    },
  })),
}));

const obtenerCarpetaMock = vi.fn();
class ErrorDriveMock extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
  ) {
    super(mensaje);
  }
  get sinAcceso() {
    return this.status === 403 || this.status === 404;
  }
}

vi.mock("./google-drive", () => ({
  correoCuentaServicio: () => "gestor@proyecto.iam.gserviceaccount.com",
  ErrorDrive: ErrorDriveMock,
  obtenerCarpeta: obtenerCarpetaMock,
}));

const {
  ALCANCE_COMPARTIR_DRIVE,
  ALCANCE_PICKER_DRIVE,
  asegurarAccesoCarpetaDrive,
  carpetaDeEstado,
  compartirCarpetaConCuentaServicio,
  compartirConPermisoCompleto,
  configOAuthDrive,
  correoDeCuentaDrive,
  crearEstadoDrive,
  leerCuentaDrive,
  leerTokenCookieDrive,
  mensajeSinAcceso,
  pickerDriveDisponible,
  respuestaPopupDrive,
  urlAutorizacionDrive,
} = await import("./google-drive-oauth");

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

describe("OAuth y auto-compartido de Google Drive Picker", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    obtenerCarpetaMock.mockReset();
    cookieTokenValor = undefined;
    cookieCuentaValor = undefined;
  });

  it("detecta disponibilidad y construye la configuración y URL de autorización con drive.file", () => {
    expect(pickerDriveDisponible()).toBe(true);
    expect(configOAuthDrive("https://hugo.aliadosoxi.com")).toEqual({
      clientId: envMock.GOOGLE_DRIVE_CLIENT_ID,
      clientSecret: envMock.GOOGLE_DRIVE_CLIENT_SECRET,
      pickerApiKey: envMock.GOOGLE_PICKER_API_KEY,
      redirectUri: "https://hugo.aliadosoxi.com/api/google-drive/callback",
      appId: "1234567890",
    });

    const url = new URL(urlAutorizacionDrive("http://localhost:3000", "estado-123"));
    expect(url.searchParams.get("scope")).toBe(ALCANCE_PICKER_DRIVE);
    expect(url.searchParams.get("state")).toBe("estado-123");
    expect(url.searchParams.get("access_type")).toBe("online");
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/google-drive/callback");
  });

  it("comparte la carpeta con la cuenta de servicio como lector y distingue 401 y 403", async () => {
    const fetchMock = vi.fn(async (_entrada: string | URL, init?: RequestInit) => {
      const cuerpo = JSON.parse(String(init?.body)) as { role: string; emailAddress: string; type: string };
      expect(cuerpo).toEqual({
        type: "user",
        role: "reader",
        emailAddress: "gestor@proyecto.iam.gserviceaccount.com",
      });
      return json({ id: "perm-1" }, 200);
    });
    vi.stubGlobal("fetch", fetchMock);

    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("compartida");

    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "unauthorized" }, 401)));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("token_invalido");

    const rechazo = (reason: string, status = 403) => vi.fn(async () => json({ error: { errors: [{ reason }] } }, status));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", rechazo("insufficientFilePermissions"));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("sin_permiso");
    vi.stubGlobal("fetch", rechazo("notFound", 404));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("no_elegida");
    vi.stubGlobal("fetch", rechazo("appNotAuthorizedToChild"));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("con_archivos");
    vi.stubGlobal("fetch", rechazo("domainPolicy"));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("politica");
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "forbidden" }, 403)));
    expect(await compartirCarpetaConCuentaServicio("carpeta-1", "tok")).toBe("fallo");
  });

  it("explica por qué no se pudo compartir la carpeta elegida", async () => {
    cookieTokenValor = JSON.stringify({ accessToken: "tok-valido", venceEn: Date.now() + 600_000, usuarioId: "u-1" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    obtenerCarpetaMock.mockRejectedValueOnce(new ErrorDriveMock("404", 404));
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { errors: [{ reason: "notFound" }] } }, 404)));
    const err = await asegurarAccesoCarpetaDrive("carpeta-1", "u-1").catch((e: unknown) => e);
    expect(err).toMatchObject({ sinAcceso: true, resultado: "no_elegida" });
    expect(mensajeSinAcceso(err as never, "gestor@x.com")).toMatch(/cambia de cuenta.*gestor@x\.com/);
    expect(mensajeSinAcceso(new ErrorDriveMock("404", 404), "gestor@x.com")).toMatch(/^El gestor no ve esa carpeta/);
  });

  it("comparte automáticamente cuando la cuenta de servicio no ve la carpeta y hay token en cookie", async () => {
    cookieTokenValor = JSON.stringify({ accessToken: "tok-valido", venceEn: Date.now() + 600_000, usuarioId: "u-1" });
    obtenerCarpetaMock
      .mockRejectedValueOnce(new ErrorDriveMock("404", 404))
      .mockResolvedValueOnce({ id: "carpeta-1", nombre: "Expediente 2026" });
    vi.stubGlobal("fetch", vi.fn(async () => json({ id: "perm-1" }, 200)));

    expect(await asegurarAccesoCarpetaDrive("carpeta-1", "u-1")).toEqual({ id: "carpeta-1", nombre: "Expediente 2026" });
    expect(obtenerCarpetaMock).toHaveBeenCalledTimes(2);
  });

  it("pide el alcance completo solo cuando el estado lleva una carpeta por compartir", () => {
    const estado = crearEstadoDrive("azar", "carpeta-1");
    expect(carpetaDeEstado(estado)).toBe("carpeta-1");
    expect(carpetaDeEstado(crearEstadoDrive("azar", null))).toBeNull();
    expect(new URL(urlAutorizacionDrive("http://localhost:3000", estado)).searchParams.get("scope")).toBe(ALCANCE_COMPARTIR_DRIVE);
  });

  it("comparte con el permiso completo solo si la persona lo aceptó", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    obtenerCarpetaMock.mockResolvedValue({ id: "carpeta-1", nombre: "Expediente" });
    const compartir = vi.fn(async () => json({ id: "perm-1" }));
    vi.stubGlobal("fetch", compartir);
    expect(await compartirConPermisoCompleto("tok", [ALCANCE_PICKER_DRIVE], "carpeta-1")).toMatchObject({ error: expect.stringMatching(/Falta aceptar/) });
    expect(compartir).not.toHaveBeenCalled();
    expect(await compartirConPermisoCompleto("tok", [ALCANCE_COMPARTIR_DRIVE], "carpeta-1")).toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { errors: [{ reason: "insufficientFilePermissions" }] } }, 403)));
    expect(await compartirConPermisoCompleto("tok", [ALCANCE_COMPARTIR_DRIVE], "carpeta-1")).toMatchObject({ error: expect.stringMatching(/no puede compartir/) });
  });

  it("recuerda la cuenta conectada, solo para el usuario que la conectó", async () => {
    cookieCuentaValor = JSON.stringify({ correo: "equipo@x.com", usuarioId: "u-1" });
    expect(await leerCuentaDrive("u-1")).toBe("equipo@x.com");
    expect(await leerCuentaDrive("u-2")).toBeNull();

    const url = new URL(urlAutorizacionDrive("http://localhost:3000", "azar", "equipo@x.com"));
    expect(url.searchParams.get("login_hint")).toBe("equipo@x.com");
    expect(url.searchParams.has("prompt")).toBe(false);

    vi.stubGlobal("fetch", vi.fn(async () => json({ user: { emailAddress: "equipo@x.com" } })));
    expect(await correoDeCuentaDrive("tok")).toBe("equipo@x.com");
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    expect(await correoDeCuentaDrive("tok")).toBeNull();
  });

  it("el popup lleva a la pestaña el motivo del fallo", async () => {
    expect(await respuestaPopupDrive(false, 200, "No se pudo compartir.").text()).toContain('{"type":"GOOGLE_DRIVE_AUTH_ERROR","error":"No se pudo compartir."}');
  });

  it("propaga el error de acceso cuando no hay token de Picker en la cookie", async () => {
    obtenerCarpetaMock.mockRejectedValueOnce(new ErrorDriveMock("404", 404));
    await expect(asegurarAccesoCarpetaDrive("carpeta-1", "u-1")).rejects.toBeInstanceOf(ErrorDriveMock);
  });

  it("ignora el token de la cookie si lo conectó otro usuario del gestor", async () => {
    cookieTokenValor = JSON.stringify({ accessToken: "tok-ajeno", venceEn: Date.now() + 600_000, usuarioId: "u-2" });
    expect(await leerTokenCookieDrive("u-1")).toBeNull();
    expect(await leerTokenCookieDrive("u-2")).toMatchObject({ accessToken: "tok-ajeno" });

    obtenerCarpetaMock.mockRejectedValueOnce(new ErrorDriveMock("404", 404));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(asegurarAccesoCarpetaDrive("carpeta-1", "u-1")).rejects.toBeInstanceOf(ErrorDriveMock);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
