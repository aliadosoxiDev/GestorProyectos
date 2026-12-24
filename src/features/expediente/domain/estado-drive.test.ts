import { describe, expect, it } from "vitest";
import { planSincronizacion, type ArchivoCopiado, type ArchivoEnDrive } from "./drive";
import { buscarArchivoDrive, listaCorta } from "./estado-drive";

const enDrive = (id: string, ruta: string, cambios: Partial<ArchivoEnDrive> = {}): ArchivoEnDrive => ({
  id, ruta, mimeType: "application/pdf", version: "1", md5: `md5-${id}`, tamano: 10, ...cambios,
});
const copiado = (a: ArchivoEnDrive, cambios: Partial<ArchivoCopiado> = {}): ArchivoCopiado => ({
  archivoId: a.id, ruta: a.ruta, versionDrive: a.version, md5: a.md5, estado: "activo", documentoId: `doc-${a.id}`, vigente: true, ...cambios,
});
const buscar = (nombre: string, archivos: ArchivoEnDrive[], copiados: ArchivoCopiado[] = []) =>
  buscarArchivoDrive(nombre, archivos, copiados, planSincronizacion(archivos, copiados));

describe("buscarArchivoDrive", () => {
  it("encuentra un archivo por copiar aunque el nombre venga sin tildes ni extensión", () => {
    const archivos = [enDrive("a", "Diagnosticos 2026/Dotación Empresa_IE Risaralda.pdf"), enDrive("b", "Decreto.pdf")];
    expect(buscar("dotacion empresa IE RIsaralda", archivos)).toEqual([
      { ruta: "Diagnosticos 2026/Dotación Empresa_IE Risaralda.pdf", situacion: "Está en Drive y falta copiarlo al expediente" },
    ]);
  });

  it("distingue lo copiado, lo cambiado, lo omitido y lo que quitó el equipo", () => {
    const a = enDrive("a", "Acta uno.pdf");
    const situacion = (archivo: ArchivoEnDrive, copiados: ArchivoCopiado[]) => buscar("acta uno", [archivo], copiados)[0].situacion;
    expect(situacion(a, [copiado(a)])).toBe("Ya está en el expediente");
    expect(situacion({ ...a, version: "2", md5: "otro" }, [copiado(a)])).toContain("versión más reciente");
    expect(situacion(a, [copiado(a, { vigente: false })])).toContain("lo quitó del expediente");
    expect(situacion(enDrive("v", "Acta uno.mp4", { mimeType: "video/mp4" }), [])).toContain("No se copia");
  });

  it("no trae archivos que solo comparten una palabra", () => {
    expect(buscar("acta de donación", [enDrive("a", "Acta de inicio.pdf")])).toHaveLength(1);
    expect(buscar("presupuesto dotación escolar", [enDrive("a", "Dotación.pdf")])).toEqual([]);
  });
});

it("listaCorta nombra los primeros y cuenta todos", () => {
  expect(listaCorta([])).toEqual({ cuantos: 0 });
  const lista = listaCorta(Array.from({ length: 30 }, (_, n) => `${n}.pdf`));
  expect(lista.cuantos).toBe(30);
  expect(lista.archivos).toHaveLength(10);
});
