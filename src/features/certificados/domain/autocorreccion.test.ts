import { describe, expect, it } from "vitest";
import type { CertificadoRedactado, FichaMaestra, NumeralCertificado } from "@/db/schema";
import { corregirDocumento, datosConfirmados, erroresDelDocumento, especificacionSedes, tituloSiguiente } from "./autocorreccion";
import { tipoCertificado } from "./catalogo";
import { armarTablaDeDatos } from "./tablas";

const alcalde = tipoCertificado("alcalde")!;
const afectacion = tipoCertificado("afectacion")!;
const NOMBRE = "Dotación para el fortalecimiento de la calidad educativa.";

const ficha: FichaMaestra = {
  datos: [
    { campo: "ID MGA", valor: "1897046", fuente: "MGA.pdf", ubicacion: "", versionId: "v1" },
    { campo: "Nombre del proyecto", valor: NOMBRE, fuente: "MGA.pdf", ubicacion: "", versionId: "v1" },
  ],
  versiones: [],
  filasAnexo: 3,
  seleccion: { propuestas: [], aprobadas: [] },
};

const titulos = ["Municipio", "Institución educativa", "Sede", "Código DANE sede", "Matrícula"];
const anexo = {
  columnas: titulos,
  filas: [
    ["Apía", "IE Santo Tomás", "Principal", "166045000023", 400],
    ["Apía", "IE Santo Tomás", "La Línea", "266045000101", 30],
    ["Pueblo Rico", "IE Dachi Drua", "Alto Guadual", "266572800016", 20],
  ],
};

const sedesDe = (ambito: string, alcance: "municipio" | "proyecto" = "municipio") => {
  const tabla = armarTablaDeDatos(anexo, especificacionSedes(titulos, alcance)!, ambito);
  if ("error" in tabla) throw new Error(tabla.error);
  return { columnas: tabla.columnas, filas: tabla.filas };
};

const numeral = (n: Partial<NumeralCertificado>): NumeralCertificado => ({ titulo: "", parrafos: [], tabla: null, notas: [], vinetas: [], ...n });

const certificado = (c: Partial<CertificadoRedactado>) => ({ ficha: [], numerales: [], ...c }) as unknown as CertificadoRedactado;

describe("autocorrección de un documento antes del Word", () => {
  it("arma las sedes del anexo del municipio del documento", () => {
    const sedes = sedesDe("Apía");
    expect(sedes.columnas).toEqual(["No.", ...titulos.slice(0, 4)]);
    expect(sedes.filas.map((f) => f[4])).toEqual(["166045000023", "266045000101"]);
    expect(especificacionSedes(["Sede", "Código DANE sede"], "municipio")).toBeNull();
    expect(especificacionSedes(titulos, "grupo")).toBeNull();
  });

  it("encuentra lo que el control del paquete reprocharía", () => {
    const contenido = certificado({
      ficha: [{ dato: "Localización", detalle: "25 sedes educativas" }],
      numerales: [numeral({ tabla: { columnas: ["Sede", "Código DANE sede"], filas: [["Alto Guadual", "266572800016"]] } })],
      erroresTablas: ["La tabla no se armó."],
    });
    const errores = erroresDelDocumento({ ficha, tipo: alcalde, ambito: "Apía", nombre: "Alcalde de Apía", contenido, sedes: sedesDe("Apía") });
    expect(errores.join("\n")).toMatch(/Falta ID MGA/);
    expect(errores.join("\n")).toMatch(/Faltan 2 códigos DANE y hay 1 repetidos/);
    expect(errores.join("\n")).toMatch(/25 sedes en la ficha y el anexo tiene 2 filas/);
    expect(errores.join("\n")).toMatch(/La tabla no se armó/);
    expect(datosConfirmados({ ficha, tipo: alcalde, ambito: "Apía", sedes: sedesDe("Apía") })).toContain("El anexo tiene 2 filas de Apía.");
  });

  it("pone la identidad de la ficha maestra, la cifra del anexo y la tabla de sedes correcta", () => {
    const contenido = certificado({
      ficha: [
        { dato: "Identificación (ID MGA)", detalle: "[código]" },
        { dato: "Localización en el municipio", detalle: "25 sedes educativas oficiales en 5 instituciones" },
      ],
      numerales: [
        numeral({ titulo: "1. ÁMBITO" }),
        numeral({ titulo: "2. SEDES", tabla: { columnas: ["Sede", "Código DANE sede"], filas: [["Alto Guadual", "266572800016"]] } }),
      ],
    });
    const sedes = sedesDe("Apía");
    const corregido = corregirDocumento({ ficha, tipo: alcalde, ambito: "Apía", contenido, sedes });
    expect(corregido.ficha).toEqual([
      { dato: "Nombre del proyecto", detalle: NOMBRE },
      { dato: "Identificación (ID MGA)", detalle: "1897046" },
      { dato: "Localización en el municipio", detalle: "2 sedes educativas oficiales en 5 instituciones" },
    ]);
    expect(corregido.numerales[1].tabla?.columnas).toEqual(["No.", "Institución educativa", "Sede", "Código DANE sede"]);
    expect(erroresDelDocumento({ ficha, tipo: alcalde, ambito: "Apía", nombre: "Alcalde", contenido: corregido, sedes })).toEqual([]);
  });

  it("agrega la tabla de sedes si el certificado del alcalde no la trae", () => {
    const contenido = certificado({ numerales: [numeral({ titulo: "PRIMERO. Ámbito." })] });
    const corregido = corregirDocumento({ ficha, tipo: alcalde, ambito: "Apía", contenido, sedes: sedesDe("Apía") });
    expect(corregido.numerales).toHaveLength(2);
    expect(corregido.numerales[1].titulo).toBe("SEGUNDO. SEDES EDUCATIVAS BENEFICIARIAS");
    expect(corregido.numerales[1].tabla?.filas).toHaveLength(2);
  });

  it("rehace la fila rota con el nombre del proyecto como etiqueta y no toca una tabla que cuadra", () => {
    const contenido = certificado({ ficha: [{ dato: NOMBRE, detalle: "1897046" }, { dato: "Cobertura", detalle: "3 sedes" }] });
    const corregido = corregirDocumento({ ficha, tipo: afectacion, ambito: "", contenido, sedes: sedesDe("", "proyecto") });
    expect(corregido.ficha).toEqual([
      { dato: "Nombre del proyecto", detalle: NOMBRE },
      { dato: "Código ID MGA", detalle: "1897046" },
      { dato: "Cobertura", detalle: "3 sedes" },
    ]);
    expect(corregido.numerales).toEqual([]);
  });

  it("deja el renglón del ID MGA por llenar si el equipo confirmó sin él", () => {
    const sinId = { ...ficha, datos: ficha.datos.filter((d) => d.campo !== "ID MGA") };
    const corregido = corregirDocumento({ ficha: sinId, tipo: afectacion, ambito: "", contenido: certificado({}), sedes: null });
    expect(corregido.ficha).toContainEqual({ dato: "Código ID MGA", detalle: "[código ID MGA]" });
    expect(erroresDelDocumento({ ficha: sinId, tipo: afectacion, ambito: "", nombre: "Afectación", contenido: corregido, sedes: null })).toEqual([]);
  });

  it("numera el numeral nuevo como los demás", () => {
    expect(tituloSiguiente([numeral({ titulo: "3. Servicios" })], "SEDES")).toBe("4. SEDES");
    expect(tituloSiguiente([numeral({ titulo: "Servicios" })], "SEDES")).toBe("SEDES");
  });
});
