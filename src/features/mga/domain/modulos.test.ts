import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import type { CodigoCoherencia } from "./coherencia";
import { vistaDelModulo } from "./modulos";
import type { RutaDato } from "./operaciones";

describe("vistaDelModulo", () => {
  const modelo = modeloCoherente();
  const indicador = { codigoDnp: null, nombre: "Informes", unidad: null, verificacion: "", meta: modelo.identificacion.poblacion.objetivo };
  modelo.programacion.indicadoresGestion = [{ ...indicador, id: "gestion" }];
  modelo.identificacion.indicadoresObjetivo = [{ ...indicador, id: "objetivo" }];
  const vista = {
    fila: { modelo },
    coherencia: (["sin_problema", "sin_riesgos", "sin_fuentes"] satisfies CodigoCoherencia[]).map((codigo) => ({ codigo })),
    pendientes: ([{ dato: "magnitud" }, { dato: "costo_operacion" }, { dato: "meta_seguimiento", id: "gestion" }, { dato: "meta_seguimiento", id: "objetivo" }] satisfies RutaDato[]).map((ruta) => ({ ruta })),
  };

  it("deja en cada módulo lo que se corrige en él", () => {
    const identificacion = vistaDelModulo(vista, "identificacion");
    expect(identificacion.coherencia).toEqual([{ codigo: "sin_problema" }]);
    expect(identificacion.pendientes.map((p) => p.ruta)).toEqual([{ dato: "magnitud" }, { dato: "meta_seguimiento", id: "objetivo" }]);
    expect(vistaDelModulo(vista, "preparacion").coherencia).toEqual([{ codigo: "sin_riesgos" }]);
    expect(vistaDelModulo(vista, "programacion").pendientes.map((p) => p.ruta)).toEqual([{ dato: "meta_seguimiento", id: "gestion" }]);
  });
});
