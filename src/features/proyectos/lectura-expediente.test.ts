import { describe, expect, it } from "vitest";
import { archivosParaLectura, buscarOpcion, camposTerminados, MAX_ARCHIVOS_LECTURA, normalizarCampo, territoriosEscritos, type CampoLectura } from "./lectura-expediente";

const sinDepartamento = { departamento: null };

describe("buscarOpcion", () => {
  it("encuentra el valor sin importar tildes ni mayúsculas", () => {
    expect(buscarOpcion(["Nariño", "Antioquia"], "NARINO")).toBe("Nariño");
  });

  it("acepta el inicio de un nombre si solo hay uno que empiece así", () => {
    expect(buscarOpcion(["Valle del Cauca", "Vaupés"], "Valle")).toBe("Valle del Cauca");
    expect(buscarOpcion(["San Andrés de Tumaco", "San Andrés de Cuerquía"], "San Andrés")).toBeNull();
  });

  it("no inventa coincidencias", () => {
    expect(buscarOpcion(["Nariño"], "Cauca")).toBeNull();
    expect(buscarOpcion(["Nariño"], "  ")).toBeNull();
  });
});

describe("normalizarCampo", () => {
  it("lleva departamento y municipios a los nombres de DIVIPOLA", () => {
    expect(normalizarCampo("departamento", "narino", sinDepartamento)).toBe("Nariño");
    expect(normalizarCampo("municipios", ["Tumaco", "pasto", "Medellín"], { departamento: "Nariño" })).toEqual([
      "San Andrés de Tumaco",
      "Pasto",
    ]);
  });

  it("no da municipios sin departamento", () => {
    expect(normalizarCampo("municipios", ["Pasto"], sinDepartamento)).toBeNull();
  });

  it("deja el BPIN solo con dígitos y descarta los que no parecen uno", () => {
    expect(normalizarCampo("bpin", "2025-0000-4001-3", sinDepartamento)).toBe("2025000040013");
    expect(normalizarCampo("bpin", "123", sinDepartamento)).toBeNull();
  });

  it("no toma una entidad nacional como beneficiaria", () => {
    for (const nacional of ["AGENCIA DE RENOVACIÓN DEL TERRITORIO", "Agencia de Renovación del Territorio (ART)", "ART", "Ministerio de Educación Nacional", "Departamento Nacional de Planeación"]) {
      expect(normalizarCampo("entidad", nacional, sinDepartamento)).toBeNull();
    }
    for (const territorial of ["Gobernación de Caldas", "Alcaldía de Artavia", "Departamento de Caldas", "Resguardo Indígena Unificado"]) {
      expect(normalizarCampo("entidad", territorial, sinDepartamento)).toBe(territorial);
    }
  });

  it("solo acepta valores de los catálogos", () => {
    expect(normalizarCampo("fase", "factibilidad", sinDepartamento)).toBe("factibilidad");
    expect(normalizarCampo("fase", "diseño", sinDepartamento)).toBeNull();
    expect(normalizarCampo("modalidad", null, sinDepartamento)).toBeNull();
    expect(normalizarCampo("tipologia", "educacion_computo_tic", sinDepartamento)).toBe("educacion_computo_tic");
    expect(normalizarCampo("tipologia", "TIC", sinDepartamento)).toBeNull();
  });

  it("limpia los signos que la pantalla no muestra", () => {
    expect(normalizarCampo("nombre", "Dotación escolar — Tumaco; sedes rurales", sinDepartamento)).toBe(
      "Dotación escolar, Tumaco, sedes rurales",
    );
  });
});

describe("camposTerminados", () => {
  it("da por terminado un campo cuando el modelo empieza el siguiente", () => {
    const entregados = new Set<CampoLectura>();
    expect(camposTerminados({ nombre: { valor: "Dot" } }, entregados)).toEqual([]);
    expect(camposTerminados({ nombre: { valor: "Dotación" }, bpin: {} }, entregados)).toEqual(["nombre"]);
  });

  it("no repite los ya entregados", () => {
    const entregados = new Set<CampoLectura>(["nombre"]);
    expect(camposTerminados({ nombre: {}, bpin: {}, descripcion: {} }, entregados)).toEqual(["bpin"]);
  });
});

describe("archivosParaLectura", () => {
  const pdf = (nombre: string) => ({ nombre, mimeType: "application/pdf" });

  it("pone primero la ficha MGA y el documento técnico, y deja fuera las imágenes", () => {
    const elegidos = archivosParaLectura([
      { nombre: "LEER.txt", mimeType: "text/plain" },
      { nombre: "foto obra 1.jpg", mimeType: "image/jpeg" },
      pdf("Planos estructurales.pdf"),
      pdf("Documento Técnico v3.pdf"),
      pdf("Ficha MGA.pdf"),
      pdf("Carta de intención.pdf"),
    ]);
    expect(elegidos.map((a) => a.nombre)).toEqual([
      "Ficha MGA.pdf",
      "Documento Técnico v3.pdf",
      "Carta de intención.pdf",
      "Planos estructurales.pdf",
      "LEER.txt",
    ]);
  });

  it("no pasa del máximo y con empate conserva el orden de subida", () => {
    const muchos = Array.from({ length: MAX_ARCHIVOS_LECTURA + 20 }, (_, i) => pdf(`anexo ${i}.pdf`));
    const elegidos = archivosParaLectura([...muchos, pdf("ficha mga.pdf")]);
    expect(elegidos).toHaveLength(MAX_ARCHIVOS_LECTURA);
    expect(elegidos[0].nombre).toBe("ficha mga.pdf");
    expect(elegidos[1].nombre).toBe("anexo 0.pdf");
  });

  it("reconoce la ficha que exporta la MGA y no la confunde con una solicitud de borrado", () => {
    const cartas = Array.from({ length: MAX_ARCHIVOS_LECTURA }, (_, i) => pdf(`Carta ${i}.pdf`));
    const elegidos = archivosParaLectura([...cartas, pdf("SOLICITUD MGA BORRADO DE ARCHIVOS.pdf"), pdf("BPINMGA20230214000118.pdf")]).map((a) => a.nombre);
    expect(elegidos[0]).toBe("BPINMGA20230214000118.pdf");
    expect(elegidos).not.toContain("SOLICITUD MGA BORRADO DE ARCHIVOS.pdf");
  });

  it("de un documento con muchas versiones lee primero las más recientes", () => {
    const elegidos = archivosParaLectura([
      pdf("Documento tecnico Eje Ajustado 11feb2024.pdf"),
      pdf("Documento tecnico 27 feb Eje.pdf"),
      pdf("DOCUMENTO TECNICO EJE 3 DE JULIO.pdf"),
      pdf("Documento tecnico Eje_NOV_2024 - 29 nov.pdf"),
      pdf("Documento tecnico 10 Marzo Eje Final 2025.pdf"),
      pdf("Carta SURA.pdf"),
    ]).map((a) => a.nombre);
    expect(elegidos).toEqual([
      "Documento tecnico 27 feb Eje.pdf",
      "DOCUMENTO TECNICO EJE 3 DE JULIO.pdf",
      "Documento tecnico 10 Marzo Eje Final 2025.pdf",
      "Carta SURA.pdf",
      "Documento tecnico Eje Ajustado 11feb2024.pdf",
      "Documento tecnico Eje_NOV_2024 - 29 nov.pdf",
    ]);
  });

  it("sin fecha, toma como más reciente la versión con el número mayor", () => {
    const fichas = ["1694020230214000118", "14564320230214000118", "11181920230214000118", "14212520230214000118"].map((n) => pdf(`Ficha_Viabilidad_${n}.pdf`));
    expect(archivosParaLectura(fichas).at(-1)?.nombre).toBe("Ficha_Viabilidad_1694020230214000118.pdf");
  });
});

describe("otrosTerritorios", () => {
  it("ubica cada municipio en su departamento y deja fuera el principal, los repetidos y las entidades nacionales", () => {
    const valor = normalizarCampo(
      "otrosTerritorios",
      [
        { departamento: "RISARALDA", municipios: ["Mistrató"], entidad: null },
        { departamento: "caldas", municipios: ["palestina", "Salento"], entidad: "Institución Educativa Monseñor Alfonso de los Ríos" },
        { departamento: "Quindio", municipios: ["Salento"], entidad: "Agencia de Renovación del Territorio" },
        { departamento: "Caldas", municipios: [], entidad: null },
      ],
      { departamento: "Risaralda" },
    );
    expect(valor).toEqual([
      { departamento: "Caldas", municipios: ["Palestina"], entidad: "Institución Educativa Monseñor Alfonso de los Ríos" },
      { departamento: "Quindío", municipios: ["Salento"], entidad: null },
    ]);
  });

  it("sin departamento principal no hay otros", () => {
    expect(normalizarCampo("otrosTerritorios", [{ departamento: "Caldas" }], sinDepartamento)).toBeNull();
  });

  it("lee los que escribe Hugo en la conversación, uno por línea", () => {
    const escritos = territoriosEscritos("Caldas | Palestina, Manizales | Gobernación de Caldas\nQuindío | Salento |");
    expect(normalizarCampo("otrosTerritorios", escritos, { departamento: "Risaralda" })).toEqual([
      { departamento: "Caldas", municipios: ["Palestina", "Manizales"], entidad: "Gobernación de Caldas" },
      { departamento: "Quindío", municipios: ["Salento"], entidad: null },
    ]);
  });
});
