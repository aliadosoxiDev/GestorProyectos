import { describe, expect, it } from "vitest";
import type { DocumentoTecnico, ValidacionFormulacion } from "@/db/schema";
import { CAPITULOS, GRUPOS } from "./domain/capitulos";
import { arbol, documentoLatex, nombreCorto, type DatosPortada } from "./documento-latex";
import { armarDocumento, dictamen, grupoDelDocumento, gruposACorregir } from "./domain/validacion";

const DATOS: DatosPortada = {
  proyecto: "Dotación de sedes educativas en Mistrató & Pueblo Rico",
  sector: "Educación",
  entidad: "Gobernación de Risaralda",
  formulador: "Aliados Oxi",
  responsable: "Por definir",
  cargo: "Por definir",
  correo: "",
  telefono: "Por definir",
  gestor: "Por definir",
  fecha: "Diciembre de 2026",
};

const DOCUMENTO: DocumentoTecnico = {
  nombreCorto: "Sedes de Mistrató",
  duracionMeses: 10,
  arbolProblemas: {
    centro: "Baja calidad educativa",
    efectos: [{ texto: "Deserción", hijos: ["Menor ingreso"] }],
    causas: [{ texto: "Equipos obsoletos [2019]", hijos: [] }],
  },
  arbolObjetivos: null,
  capitulos: [
    {
      id: "problema",
      bloques: [{ tipo: "parrafo", texto: "El 45 % de las sedes tiene **equipos obsoletos** y el costo es de $1.200_000.\n\nSegundo párrafo." }],
      apartados: [
        {
          nivel: 3,
          titulo: "Magnitud #1",
          bloques: [
            { tipo: "tabla", titulo: "Sedes", columnas: ["Sede", "Estudiantes", "Equipos"], filas: [["La María", "223"], ["Liceo", "521", "40", "sobra"]], fuente: "Certificado SED" },
            { tipo: "lista", items: ["uno", " ", "dos ~ tres"] },
          ],
        },
      ],
    },
  ],
  vacios: [],
};

describe("documentoLatex", () => {
  const fuente = documentoLatex(DATOS, DOCUMENTO);

  it("escapa el texto de los datos y del agente", () => {
    expect(fuente).toContain("\\proyecto{Dotación de sedes educativas en Mistrató \\& Pueblo Rico}");
    expect(fuente).toContain("45 \\%");
    expect(fuente).toContain("\\$1.200\\_000");
    expect(fuente).toContain("\\subsubsection{Magnitud \\#1}");
    expect(fuente).toContain("dos \\textasciitilde{} tres");
  });

  it("convierte la negrita y conserva los párrafos", () => {
    expect(fuente).toContain("\\textbf{equipos obsoletos}");
    expect(fuente).toMatch(/000\.\n\nSegundo párrafo\./);
  });

  it("completa o recorta las filas de una tabla y alinea las columnas numéricas a la derecha", () => {
    expect(fuente).toContain("{L R R}");
    expect(fuente).toContain("La María & 223 &  \\\\");
    expect(fuente).toContain("Liceo & 521 & 40 \\\\");
    expect(fuente).not.toContain("sobra");
  });

  it("pone el árbol en su capítulo aunque el agente no lo ubique", () => {
    expect(fuente).toContain("\\arbolproblemas");
    expect(fuente).toContain("[{Deserción} [{Menor ingreso}]]");
    expect(fuente).toContain("[{Equipos obsoletos {[}2019{]}}]");
  });

  it("omite un árbol sin causas, efectos o centro para no romper forest", () => {
    expect(arbol("problemas", { centro: "Problema", efectos: [{ texto: "Efecto", hijos: [] }], causas: [] })).toBe("");
    expect(arbol("problemas", { centro: "Problema", efectos: [], causas: [{ texto: "Causa", hijos: [] }] })).toBe("");
    expect(arbol("problemas", { centro: "   ", efectos: [{ texto: "Efecto", hijos: [] }], causas: [{ texto: "Causa", hijos: [] }] })).toBe("");
  });

  it("reduce el espaciado entre columnas cuando la tabla tiene más de 6 columnas", () => {
    const conTablaAncha: DocumentoTecnico = {
      ...DOCUMENTO,
      capitulos: [
        {
          id: "cronograma",
          bloques: [
            {
              tipo: "tabla",
              titulo: "Cronograma",
              columnas: ["Etapa", "Actividad", "M1", "M2", "M3", "M4", "M5"],
              filas: [["Ejecución", "Obra", "X", "X", "X", "X", "X"]],
              fuente: "Elaboración propia",
            },
          ],
          apartados: [],
        },
      ],
    };
    expect(documentoLatex(DATOS, conTablaAncha)).toContain("{\\setlength{\\tabcolsep}{3pt}\n\\begin{tablahugo}{Cronograma}");
  });

  it("incluye todos los capítulos de la plantilla, con aviso los que faltan", () => {
    for (const c of CAPITULOS) expect(fuente).toContain(`{${c.titulo}}`);
    expect(fuente).toContain("Capítulo pendiente de redacción.");
    expect(fuente).toContain("\\section*{Introducción}");
  });

  it("usa el nombre del proyecto recortado si el nombre corto quedó por confirmar o supera 60 caracteres", () => {
    expect(nombreCorto("Sedes de Mistrató", DATOS.proyecto)).toBe("Sedes de Mistrató");
    expect(nombreCorto("por confirmar", "Proyecto corto")).toBe("Proyecto corto");
    expect(nombreCorto("", "x".repeat(80))).toHaveLength(60);
    expect(nombreCorto("y".repeat(80), "Proyecto corto")).toHaveLength(60);
  });

  it("deja por definir los datos vacíos", () => {
    expect(fuente).toContain("\\correo{Por definir}");
    expect(fuente).toContain("\\duracion{10}");
  });

  it("limpia rayas largas y semirrayas en el documento técnico", () => {
    const conRayas: DocumentoTecnico = {
      ...DOCUMENTO,
      capitulos: [
        {
          id: "problema",
          bloques: [{ tipo: "parrafo", texto: "Equipos actualizados —10.627 obsoletos—; perfiles 20–40 Mbps." }],
          apartados: [],
        },
      ],
    };
    const salida = documentoLatex(DATOS, conRayas);
    expect(salida).toContain("Equipos actualizados (10.627 obsoletos); perfiles 20-40 Mbps.");
    expect(salida).not.toMatch(/[—–]/);
  });
});

describe("rondas del validador", () => {
  const validacion = (observaciones: ValidacionFormulacion["observaciones"]) => dictamen({ resumen: "r", observaciones });

  it("pasa sin observaciones altas", () => {
    expect(validacion([{ capitulo: "riesgos", severidad: "media", detalle: "d", sugerencia: "s" }]).pasa).toBe(true);
    expect(validacion([{ capitulo: "riesgos", severidad: "alta", detalle: "d", sugerencia: "s" }]).pasa).toBe(false);
  });

  it("corrige solo los grupos con observaciones altas o medias", () => {
    const grupos = gruposACorregir(
      validacion([
        { capitulo: "riesgos", severidad: "alta", detalle: "d", sugerencia: "s" },
        { capitulo: "poblacion", severidad: "baja", detalle: "d", sugerencia: "s" },
      ]),
    );
    expect(grupos.map((g) => g.id)).toEqual(["gestion"]);
  });

  it("una observación general alta rehace todo", () => {
    expect(gruposACorregir(validacion([{ capitulo: "general", severidad: "alta", detalle: "d", sugerencia: "s" }]))).toHaveLength(GRUPOS.length);
  });

  it("arma el documento en el orden de la plantilla y lo vuelve a partir por grupo", () => {
    const documento = armarDocumento({
      gestion: { capitulos: [{ id: "riesgos", bloques: [], apartados: [] }], vacios: ["valor del predio"] },
      planteamiento: {
        capitulos: [{ id: "problema", bloques: [], apartados: [] }, { id: "introduccion", bloques: [], apartados: [] }],
        vacios: ["valor del predio", "población"],
        nombreCorto: "Corto",
        duracionMeses: 8,
      },
    });
    expect(documento.capitulos.map((c) => c.id)).toEqual(["introduccion", "problema", "riesgos"]);
    expect(documento.vacios).toEqual(["valor del predio", "población"]);
    expect(documento.nombreCorto).toBe("Corto");
    expect(grupoDelDocumento(documento, GRUPOS[3]).capitulos.map((c) => c.id)).toEqual(["riesgos"]);
    expect(grupoDelDocumento(documento, GRUPOS[0])).toMatchObject({ nombreCorto: "Corto", duracionMeses: 8 });
  });
});
