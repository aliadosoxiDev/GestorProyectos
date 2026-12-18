import { describe, expect, it } from "vitest";
import { rutasDelPaquete, type ArchivoDelPaquete } from "./paquete";

const a = (tipo: string, ambito = "", dia = 1): ArchivoDelPaquete => ({ tipo, ambito, creado: new Date(2026, 11, dia), storagePath: `${tipo}-${ambito}` });

describe("rutasDelPaquete", () => {
  it("numera como la carpeta que se envía a la entidad", () => {
    const municipios = ["Santuario", "Apía", "Balboa", "Belén de Umbría", "Guática", "La Celia", "La Virginia", "Marsella", "Mistrató", "Pueblo Rico", "Quinchía", "Santa Rosa de Cabal"];
    const rutas = rutasDelPaquete(
      [
        a("unico"),
        a("afectacion"),
        a("planeacion"),
        a("precios"),
        a("sectorial", "Secretaría de Educación Departamental"),
        ...municipios.map((m) => a("alcalde", m)),
        a("etnico", "Pueblo Rico"),
        a("etnico", "Mistrató"),
        a("cotizacion", "Muebles de carga", 2),
        a("cotizacion", "Equipos de cómputo y licencias", 1),
      ],
      { nombre: "Anexo A. Relación de sedes y estado de afectación.xlsx", storagePath: "anexo" },
      true,
    ).map((e) => e.ruta);

    expect(rutas.slice(0, 7)).toEqual([
      "1. Certificado de afectación (Gobernador).docx",
      "2. Certificado de planeación, riesgo no mitigable, uso del suelo y planes de desarrollo (Planeación Departamental).docx",
      "3. Certificado de precios (Planeación Departamental).docx",
      "4. Certificado único (Gobernador).docx",
      "5. Certificado de la Secretaría de Educación Departamental.docx",
      "6. Certificados de los alcaldes/6.01 Certificado del alcalde de Apía.docx",
      "6. Certificados de los alcaldes/6.02 Certificado del alcalde de Balboa.docx",
    ]);
    expect(rutas).toContain("6. Certificados de los alcaldes/6.12 Certificado del alcalde de Santuario.docx");
    expect(rutas.slice(-5)).toEqual([
      "7. Certificados de plan de vida o etnodesarrollo/7.1 Certificado de plan de vida o etnodesarrollo de Mistrató.docx",
      "7. Certificados de plan de vida o etnodesarrollo/7.2 Certificado de plan de vida o etnodesarrollo de Pueblo Rico.docx",
      "8. Solicitudes de cotización/8.1 Solicitud de cotización. Equipos de cómputo y licencias.docx",
      "8. Solicitudes de cotización/8.2 Solicitud de cotización. Muebles de carga.docx",
      "Anexo A. Relación de sedes y estado de afectación.xlsx",
    ]);
  });

  it("salta los tipos sin archivo y nombra al alcalde como representante de un municipio", () => {
    const rutas = rutasDelPaquete([a("afectacion"), a("cotizacion", "Interventoría del proyecto")], null, false).map((e) => e.ruta);
    expect(rutas).toEqual(["1. Certificado de afectación (Alcalde).docx", "2. Solicitud de cotización. Interventoría del proyecto.docx"]);
  });
});
