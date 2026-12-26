import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const CUENTA = { client_email: "gestor@proyecto.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

vi.mock("@/env", () => ({ env: { GOOGLE_DRIVE_CREDENCIALES: JSON.stringify(CUENTA) } }));

const { correoCuentaServicio, ErrorDrive, listarArchivosCarpeta, obtenerCarpeta } = await import("./google-drive");

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

/** Drive simulado: una carpeta raíz con un PDF, una Hoja de Google y una subcarpeta con otro PDF. */
function driveSimulado() {
  const hijos: Record<string, unknown[]> = {
    raiz: [
      { id: "f1", name: "mga.pdf", mimeType: "application/pdf", version: "3", md5Checksum: "abc", size: "120" },
      { id: "h1", name: "Presupuesto", mimeType: "application/vnd.google-apps.spreadsheet", version: "8" },
      { id: "sub", name: "Estudios", mimeType: "application/vnd.google-apps.folder" },
    ],
    sub: [{ id: "f2", name: "suelos/2026.pdf", mimeType: "application/pdf", version: "1", md5Checksum: "def", size: "50" }],
  };
  return vi.fn(async (entrada: string | URL, init?: RequestInit) => {
    const url = new URL(entrada);
    if (url.hostname === "oauth2.googleapis.com") {
      const assertion = new URLSearchParams(String(init?.body)).get("assertion")!;
      const [cabecera, carga, firma] = assertion.split(".");
      const valida = createVerify("RSA-SHA256").update(`${cabecera}.${carga}`).verify(publicKey, Buffer.from(firma, "base64url"));
      const claims = JSON.parse(Buffer.from(carga, "base64url").toString());
      if (!valida || claims.iss !== CUENTA.client_email || !claims.scope.endsWith("drive.readonly")) return json({ error: "invalid_grant" }, 400);
      return json({ access_token: "token", expires_in: 3600 });
    }
    if (url.pathname === "/drive/v3/files") {
      const padre = url.searchParams.get("q")!.match(/'([^']+)' in parents/)![1];
      return json({ files: hijos[padre] ?? [] });
    }
    if (url.pathname === "/drive/v3/files/raiz") return json({ id: "raiz", name: "Expediente puente", mimeType: "application/vnd.google-apps.folder" });
    if (url.pathname === "/drive/v3/files/f1") return json({ id: "f1", name: "mga.pdf", mimeType: "application/pdf" });
    return json({ error: { message: "File not found" } }, 404);
  });
}

describe("cliente de Google Drive", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("muestra el correo de la cuenta de servicio", () => {
    expect(correoCuentaServicio()).toBe(CUENTA.client_email);
  });

  it("lista la carpeta y sus subcarpetas con la ruta de cada archivo", async () => {
    vi.stubGlobal("fetch", driveSimulado());

    expect(await listarArchivosCarpeta("raiz")).toEqual([
      { id: "f1", ruta: "mga.pdf", mimeType: "application/pdf", version: "3", md5: "abc", tamano: 120 },
      { id: "h1", ruta: "Presupuesto", mimeType: "application/vnd.google-apps.spreadsheet", version: "8", md5: null, tamano: null },
      { id: "f2", ruta: "Estudios/suelos-2026.pdf", mimeType: "application/pdf", version: "1", md5: "def", tamano: 50 },
    ]);
  });

  it("sigue los accesos directos a archivos y dice cuáles no se pueden copiar", async () => {
    const drive = driveSimulado();
    const atajo = (id: string, targetId: string, targetMimeType = "application/pdf") => ({
      id, name: `Atajo ${id}`, mimeType: "application/vnd.google-apps.shortcut", shortcutDetails: { targetId, targetMimeType },
    });
    vi.stubGlobal("fetch", vi.fn(async (entrada: string | URL, init?: RequestInit) => {
      const url = new URL(entrada);
      if (url.searchParams.get("q")?.includes("'sub'")) {
        return json({ files: [atajo("1", "fuera"), atajo("2", "fuera"), atajo("3", "f1"), atajo("4", "ajeno"), atajo("5", "otra", "application/vnd.google-apps.folder")] });
      }
      if (url.pathname === "/drive/v3/files/fuera") return json({ id: "fuera", name: "Acta.pdf", mimeType: "application/pdf", version: "4", md5Checksum: "xyz", size: "9" });
      return drive(entrada, init);
    }));

    const lista = await listarArchivosCarpeta("raiz");
    expect(lista.map((a) => a.ruta)).toEqual(["mga.pdf", "Presupuesto", "Estudios/Acta.pdf", "Estudios/Atajo 4", "Estudios/Atajo 5"]);
    expect(lista[2]).toEqual({ id: "fuera", ruta: "Estudios/Acta.pdf", mimeType: "application/pdf", version: "4", md5: "xyz", tamano: 9 });
    expect(lista[3].omitir).toContain("no puede ver");
    expect(lista[4].omitir).toContain("una carpeta");
  });

  it("no confunde una carpeta que dejaron de compartir o mandaron a la papelera con una vacía", async () => {
    const drive = driveSimulado();
    vi.stubGlobal("fetch", drive);
    // Drive lista una carpeta ajena con 200 y sin archivos.
    await expect(listarArchivosCarpeta("ajena")).rejects.toMatchObject({ sinAcceso: true });

    vi.stubGlobal("fetch", vi.fn(async (entrada: string | URL, init?: RequestInit) =>
      new URL(entrada).pathname === "/drive/v3/files/raiz"
        ? json({ id: "raiz", name: "Expediente", mimeType: "application/vnd.google-apps.folder", trashed: true })
        : drive(entrada, init),
    ));
    await expect(listarArchivosCarpeta("raiz")).rejects.toMatchObject({ sinAcceso: true });
  });

  it("reintenta si Drive falla de forma pasajera y no confunde la cuota con falta de acceso", async () => {
    vi.useFakeTimers();
    try {
      const drive = driveSimulado();
      let fallos = 0;
      const cuota = () => json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, 403);
      vi.stubGlobal("fetch", vi.fn(async (entrada: string | URL, init?: RequestInit) => {
        if (new URL(entrada).pathname === "/drive/v3/files" && fallos < 3) {
          fallos++;
          if (fallos === 1) return cuota();
          if (fallos === 2) return json({}, 500);
          throw new TypeError("fetch failed");
        }
        return drive(entrada, init);
      }));
      const lista = listarArchivosCarpeta("raiz");
      await vi.runAllTimersAsync();
      expect(await lista).toHaveLength(3);

      vi.stubGlobal("fetch", vi.fn(async () => cuota()));
      const error = obtenerCarpeta("raiz").catch((e: unknown) => e);
      await vi.runAllTimersAsync();
      expect(await error).toMatchObject({ status: 403, sinAcceso: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("valida que el enlace sea de una carpeta y distingue la falta de acceso", async () => {
    vi.stubGlobal("fetch", driveSimulado());

    expect(await obtenerCarpeta("raiz")).toEqual({ id: "raiz", nombre: "Expediente puente" });
    await expect(obtenerCarpeta("f1")).rejects.toMatchObject({ status: 400 });
    const error = await obtenerCarpeta("ajena").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorDrive);
    expect((error as InstanceType<typeof ErrorDrive>).sinAcceso).toBe(true);
  });
});
