import { describe, expect, it } from "vitest";
import type { CapituloDocumento, DocumentoTecnico } from "@/db/schema";
import { CAPITULOS, GRUPOS } from "./capitulos";
import { capitulosQueFaltan, completarGrupo, revisarCapitulos } from "./capitulos-faltantes";

const gestion = GRUPOS.find((g) => g.id === "gestion")!;
const cap = (id: string, texto = `Texto de ${id}`): CapituloDocumento => ({ id, bloques: [{ tipo: "parrafo", texto }], apartados: [] });
const ids = (cs: readonly { id: string }[]) => cs.map((c) => c.id);

describe("capítulos que faltan", () => {
  const salida = { capitulos: [cap("riesgos"), cap("sostenibilidad", " "), cap("cronograma")], vacios: ["a"] };

  it("cuenta los que no vinieron y los vacíos", () => {
    expect(ids(capitulosQueFaltan(salida, gestion))).toEqual(["sostenibilidad", "resultados", "indicadores"]);
    expect(capitulosQueFaltan({ capitulos: gestion.capitulos.map((id) => cap(id)), vacios: [] }, gestion)).toEqual([]);
  });

  it("completa solo lo que falta, sin tocar lo escrito ni aceptar otro vacío", () => {
    const completa = completarGrupo(salida, { capitulos: [cap("riesgos", "Otro"), cap("sostenibilidad"), cap("resultados", "")], vacios: ["a", "b"] }, gestion);
    expect(ids(capitulosQueFaltan(completa, gestion))).toEqual(["resultados", "indicadores"]);
    expect(completa.capitulos.filter((c) => c.id === "riesgos")).toEqual([cap("riesgos")]);
    expect(completa.capitulos.filter((c) => c.id === "sostenibilidad")).toEqual([cap("sostenibilidad")]);
    expect(completa.vacios).toEqual(["a", "b"]);
  });

  it("en el documento son observaciones altas, y una tabla del código cuenta como contenido", () => {
    const capitulos = CAPITULOS.map((c) => cap(c.id)).filter((c) => c.id !== "riesgos");
    const cadena = capitulos.find((c) => c.id === "cadena")!;
    cadena.bloques = [{ tipo: "vista", cual: "cadena" }];
    const documento: DocumentoTecnico = { nombreCorto: "", duracionMeses: null, arbolProblemas: null, arbolObjetivos: null, vacios: [], capitulos };
    expect(revisarCapitulos(documento)).toMatchObject([{ capitulo: "riesgos", severidad: "alta" }]);
  });
});
