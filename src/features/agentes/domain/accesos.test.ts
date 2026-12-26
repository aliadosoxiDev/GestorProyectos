import { describe, expect, it } from "vitest";
import type { AccionFase, AccionMensajeFase, EdicionFase } from "@/db/schema";
import { piezaPorId } from "@/features/proyectos/domain/escritorio";
import { accesosDelMensaje } from "./accesos";

const accion = (tipo: AccionFase, lanzada: boolean | null = true): AccionMensajeFase => ({ tipo, indicaciones: null, lanzada });
const edicion = (tipo: EdicionFase["tipo"]) => ({ tipo }) as EdicionFase;

describe("accesosDelMensaje", () => {
  it("lleva a lo que cambió y a lo que lanzó, sin repetir", () => {
    expect(accesosDelMensaje({ edicion: [edicion("presupuesto"), edicion("modelo"), edicion("presupuesto")] })).toEqual([
      { carpeta: "presupuesto" },
      { carpeta: "mga", pieza: "modelo" },
    ]);
    expect(accesosDelMensaje({ edicion: [edicion("requisito")], accion: accion("evaluar") })).toEqual([{ carpeta: "evaluacion", pieza: "requisitos" }]);
  });

  it("no lleva a lo deshecho, lo que falló ni lo que no se ha lanzado", () => {
    expect(accesosDelMensaje({ edicion: [edicion("capitulo")], deshecha: { en: "2026-12-22T00:00:00Z", por: "x" } })).toEqual([]);
    expect(accesosDelMensaje({ accion: accion("redactar", false) })).toEqual([]);
    expect(accesosDelMensaje({ accion: accion("redactar", null) })).toEqual([]);
    expect(accesosDelMensaje({})).toEqual([]);
  });

  it("toda pieza a la que lleva una acción existe en el escritorio", () => {
    const tipos: AccionFase[] = ["idear", "aprobar_idea", "evaluar", "armar_presupuesto", "preparar_certificados", "redactar", "aprobar_evaluacion", "aprobar_documento", "declarar_listo"];
    for (const { carpeta, pieza } of tipos.flatMap((t) => accesosDelMensaje({ accion: accion(t) }))) {
      if (pieza) expect(piezaPorId(carpeta, pieza)).not.toBeNull();
    }
  });
});
