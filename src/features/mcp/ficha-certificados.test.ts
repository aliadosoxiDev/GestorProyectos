import { expect, it } from "vitest";
import type { FichaMaestra } from "@/db/schema";
import { fichaParaLeer } from "./ficha-certificados";

it("trae los datos y las cifras de la ficha sin los identificadores internos", () => {
  const ficha: FichaMaestra = {
    datos: [{ campo: "Entidad", valor: "Gobernación", fuente: "Ficha del proyecto", ubicacion: "Entidad", versionId: "id-interno" }],
    filasAnexo: 137, filtroAnexo: "Habitabilidad: Habitable (Verde)", versiones: ["id-interno"], fuentes: ["id-interno"], versionAnexo: "id-interno", huellaInterna: "id-interno",
    pendientes: ["Definir la opción"], seleccion: { propuestas: [] }, control: { municipios: ["Apía"], errores: [], departamental: true },
    cruces: [{
      fuente: { titulo: "Piezas", clase: "entrega", documento: "Libro.xlsx", hoja: null, claveAnexo: ["Código"], clave: ["Código"], columna: "Piezas" },
      por: "codigo", unidad: { uno: "sede", varios: "sedes", femenino: true }, activos: 21, conDato: 2, sinFila: 0, dudosos: 0, ajenas: 0, suma: 9, valores: [],
      porMunicipio: [{ municipio: "Apía", activos: 21, conDato: 2, suma: 9 }],
    }],
  };
  const leida = fichaParaLeer(ficha);
  expect(JSON.stringify(leida)).not.toContain("id-interno");
  expect(leida).toMatchObject({ filasAnexo: 137, filtroAnexo: ficha.filtroAnexo, pendientes: ficha.pendientes, control: ficha.control, cruces: [{ suma: 9, porMunicipio: { Apía: "2 de 21, suma 9" } }] });
});
