import { describe, expect, it } from "vitest";
import { avanzar, sincronizar, vistaDe, type Maquina } from "@/lib/reproduccion-edicion";
import { DATOS_VACIOS, progresoFicha, type DatosAsistente } from "./formulario";
import {
  cambiosVisualesFicha,
  datosVisiblesFicha,
  TIEMPOS_FICHA,
  type CampoFicha,
} from "./reproduccion-ficha";

function correr(m: Maquina<CampoFicha> | null, desde: number, hasta: number) {
  let actual = m;
  for (let t = desde; actual && t <= hasta; t += 16) actual = avanzar(actual, t, TIEMPOS_FICHA);
  return actual;
}

describe("reproducción visual de la ficha de proyecto", () => {
  it("convierte valores de catálogo y agrupa ubicación en orden de lectura", () => {
    const antes: DatosAsistente = { ...DATOS_VACIOS, estado: "ideacion" };
    const despues: DatosAsistente = {
      ...antes,
      nombre: "Infraestructura Escolar",
      origen: "propio",
      departamento: "Risaralda",
      municipios: ["Pereira"],
      descripcion: "Mejoramiento de infraestructura escolar.",
    };

    expect(cambiosVisualesFicha(antes, despues)).toEqual([
      { campo: "nombre", indice: null, texto: "Infraestructura Escolar", antes: "" },
      { campo: "origen", indice: null, texto: "Propio", antes: "" },
      { campo: "municipios", indice: null, texto: "Pereira, Risaralda", antes: "" },
      { campo: "descripcion", indice: null, texto: "Mejoramiento de infraestructura escolar.", antes: "" },
    ]);
  });

  it("solo muestra formuladoPor cuando el origen es externo", () => {
    const antes: DatosAsistente = { ...DATOS_VACIOS, estado: "expediente", origen: "propio", formuladoPor: "Tercero" };
    const despues: DatosAsistente = { ...antes, origen: "externo" };
    expect(cambiosVisualesFicha(antes, despues)).toEqual([
      { campo: "origen", indice: null, texto: "Externo", antes: "Propio" },
      { campo: "formuladoPor", indice: null, texto: "Tercero", antes: "" },
    ]);
  });

  it("avanza el progreso de la ficha a medida que Hugo termina cada campo", () => {
    const antes: DatosAsistente = { ...DATOS_VACIOS, estado: "ideacion" };
    const despues: DatosAsistente = {
      ...antes,
      nombre: "Aula Viva",
      origen: "propio",
      descripcion: "Proyecto orientado a mejorar aulas.",
    };
    const objetivos = cambiosVisualesFicha(antes, despues);

    let m = sincronizar(null, { clave: "t1", objetivos, final: true, confirmada: true }, () => "", 0);
    expect(progresoFicha(datosVisiblesFicha(despues, antes, vistaDe(m!))).completados).toBe(0);

    // Termina nombre ("Aula Viva" -> ~650ms vuelo + ~240ms escritura).
    m = correr(m, 0, 1_100);
    expect(vistaDe(m!).campos[0].estado).toBe("hecho");
    expect(progresoFicha(datosVisiblesFicha(despues, antes, vistaDe(m!))).completados).toBe(1);

    // Termina todo y entra en cierre.
    m = correr(m, 1_100, 4_500);
    expect(vistaDe(m!).cierre).toBe(true);
    expect(progresoFicha(datosVisiblesFicha(despues, antes, vistaDe(m!))).lista).toBe(true);
    expect(correr(m, 4_500, 4_500 + TIEMPOS_FICHA.cierre + 100)).toBeNull();
  });

  it("actualiza ubicación cuando llegan departamento y municipios por separado", () => {
    const antes: DatosAsistente = { ...DATOS_VACIOS };
    const soloDep: DatosAsistente = { ...antes, departamento: "Risaralda" };
    let m = sincronizar(
      null,
      { clave: "l1", objetivos: cambiosVisualesFicha(antes, soloDep), final: false, confirmada: false },
      () => "",
      0,
    );
    m = correr(m, 0, 1_500);
    expect(vistaDe(m!).campos[0]).toMatchObject({ campo: "municipios", texto: "Risaralda", estado: "escribiendo" });

    const conMun: DatosAsistente = { ...soloDep, municipios: ["Pereira"] };
    m = sincronizar(
      m,
      { clave: "l1", objetivos: cambiosVisualesFicha(antes, conMun), final: true, confirmada: true },
      () => "",
      1_500,
    );
    m = correr(m, 1_500, 2_200);
    expect(vistaDe(m!).campos[0]).toMatchObject({ campo: "municipios", texto: "Pereira, Risaralda", estado: "cierre" });
    expect(correr(m, 2_200, 3_600)).toBeNull();
  });
});
