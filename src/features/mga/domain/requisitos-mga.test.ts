import { describe, expect, it } from "vitest";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { operarModelo } from "../operar";
import { modeloMgaSchema, operacionEstructuralSchema } from "../schemas";
import { textoModelo } from "../texto-agentes";
import { armarModelo } from "./armado";
import { enColombia } from "./localizacion";
import { datoEn, type OperacionModelo } from "./operaciones";
import { PAPELES } from "./participantes";

/** Participantes, características, indicadores del objetivo y de gestión, supuestos, análisis técnico y localización. */

const AHORA = new Date("2026-12-23T12:00:00.000Z");
let n = 0;
const intentar = (m: ModeloMga, operaciones: OperacionModelo[]) => operarModelo(m, operaciones, { autor: "u1", ahora: AHORA, nuevoId: () => `nuevo-${++n}` });
function operar(m: ModeloMga, operaciones: OperacionModelo[]) {
  const resultado = intentar(m, operaciones);
  if ("error" in resultado) throw new Error(resultado.error);
  return resultado;
}

/** Un modelo guardado antes de que existieran estos campos. */
function anterior(): ModeloMga {
  const m = modeloCoherente();
  delete m.identificacion.indicadoresObjetivo;
  delete m.programacion.indicadoresGestion;
  delete m.preparacion.analisisTecnico;
  delete m.preparacion.factoresLocalizacion;
  return m;
}

describe("lo que pide la MGA", () => {
  it("agrega, cambia y quita un participante", () => {
    const { modelo, nuevos } = operar(anterior(), [
      { op: "agregarParticipante", actor: "Municipal", entidad: " Alcaldía ", posicion: "cooperante", interes: "Mejorar las aulas", contribucion: "" },
    ]);
    const cambiado = operar(modelo, [{ op: "cambiarParticipante", id: nuevos[0], contribucion: "Recibe y mantiene" }]).modelo;
    expect(cambiado.identificacion.participantes.at(-1)).toEqual({
      id: nuevos[0], actor: "Municipal", entidad: "Alcaldía", posicion: "cooperante", interes: "Mejorar las aulas", contribucion: "Recibe y mantiene",
    });
    expect(operar(cambiado, [{ op: "quitar", id: nuevos[0] }]).modelo.identificacion.participantes).toEqual(anterior().identificacion.participantes);
    expect(intentar(modelo, [{ op: "cambiarParticipante", id: nuevos[0], entidad: " " }])).toHaveProperty("error");
  });

  it("escribe el papel fijo de la entidad y después lo propio del proyecto", () => {
    const art = { op: "agregarParticipante", actor: "Nacional", entidad: "ART", posicion: "cooperante", interes: "Cerrar brechas" } as const;
    const { modelo, nuevos } = operar(anterior(), [
      { ...art, papel: "art", contribucion: "" },
      { ...art, papel: "contribuyente", contribucion: `${PAPELES.contribuyente} Monto por confirmar.` },
      { ...art, papel: null, contribucion: "Apoya" },
    ]);
    const contribuciones = (m: ModeloMga) => nuevos.map((id) => m.identificacion.participantes.find((p) => p.id === id)?.contribucion);
    expect(contribuciones(modelo)).toEqual([PAPELES.art, `${PAPELES.contribuyente} Monto por confirmar.`, "Apoya"]);
    const cambiado = operar(modelo, [
      { op: "cambiarParticipante", id: nuevos[0], interes: "Otro" },
      { op: "cambiarParticipante", id: nuevos[1], contribucion: "Lo que escriba el equipo" },
      { op: "cambiarParticipante", id: nuevos[2], papel: "dnp" },
    ]).modelo;
    expect(contribuciones(cambiado)).toEqual([PAPELES.art, "Lo que escriba el equipo", PAPELES.dnp]);
  });

  it("agrega indicadores a un modelo anterior, fija su meta y los quita", () => {
    const { modelo, nuevos } = operar(anterior(), [
      { op: "agregarSeguimiento", mide: "objetivo", nombre: "Permanencia", codigoDnp: null, unidad: "Porcentaje", verificacion: "SIMAT" },
      { op: "agregarSeguimiento", mide: "gestion", nombre: "Informes", codigoDnp: "9900G054", unidad: "Número", verificacion: "Informes" },
      { op: "agregarCaracteristica", categoria: "Masculino" },
    ]);
    const conCifras = operar(modelo, [
      { op: "fijarDato", ruta: { dato: "meta_seguimiento", id: nuevos[1] }, valor: 8, respaldo: { tipo: "confirmado", por: "u1", cita: null } },
      { op: "fijarDato", ruta: { dato: "caracteristica", id: nuevos[2] }, valor: 48, respaldo: { tipo: "confirmado", por: "u1", cita: null } },
    ]).modelo;
    expect(datoEn(conCifras, { dato: "meta_seguimiento", id: nuevos[1] })?.valor).toBe(8);
    expect(datoEn(conCifras, { dato: "caracteristica", id: nuevos[2] })?.valor).toBe(48);
    expect(modeloMgaSchema.parse(conCifras)).toEqual(conCifras);
    const quitados = operar(conCifras, nuevos.map((id) => ({ op: "quitar" as const, id }))).modelo;
    expect(quitados.identificacion.indicadoresObjetivo).toEqual([]);
    expect(quitados.programacion.indicadoresGestion).toEqual([]);
  });

  it("rechaza un código de gestión que no tiene la forma del catálogo", () => {
    const agregar = (codigoDnp: string | null) => intentar(anterior(), [{ op: "agregarSeguimiento", mide: "gestion", nombre: "Informes", codigoDnp, unidad: null, verificacion: "" }]);
    expect(agregar("000000531")).toEqual({ error: expect.stringContaining("9900G054") });
    for (const bueno of ["9900G054", "2200G0010", null]) expect(agregar(bueno)).not.toHaveProperty("error");
    expect(intentar(modeloCoherente(), [{ op: "cambiarSeguimiento", id: "gestion", codigoDnp: "531" }])).toHaveProperty("error");
  });

  it("solo acepta coordenadas de Colombia", () => {
    expect([enColombia(5.297, -75.883), enColombia(12.58, -81.7), enColombia(5.297, 75.883), enColombia(-75.883, 5.297), enColombia(715.17, -74.7)]).toEqual([true, true, false, false, false]);
    expect(intentar(modeloCoherente(), [{ op: "cambiarSitio", id: "sitio", coordenadas: { latitud: 5.297, longitud: 75.883 } }])).toEqual({ error: expect.stringContaining("no son de Colombia") });
    const { modelo } = operar(modeloCoherente(), [{ op: "cambiarSitio", id: "sitio", coordenadas: { latitud: 5.3, longitud: -75.9 } }]);
    expect(modelo.sitios[0].coordenadas).toEqual([5.3, -75.9]);
    expect(operar(modelo, [{ op: "cambiarSitio", id: "sitio", coordenadas: null }]).modelo.sitios[0].coordenadas).toBeNull();
  });

  it("guarda el supuesto, el análisis técnico y los factores sin repetir", () => {
    const { modelo } = operar(anterior(), [
      { op: "cambiarRiesgo", id: "riesgo", supuesto: "Entrega a tiempo" },
      { op: "texto", campo: "analisisTecnico", texto: "Pupitres con norma" },
      { op: "localizacion", factores: ["topografia", "topografia", "transporte"] },
    ]);
    expect(modelo.preparacion.riesgos[0].supuesto).toBe("Entrega a tiempo");
    expect(modelo.preparacion.analisisTecnico).toBe("Pupitres con norma");
    expect(modelo.preparacion.factoresLocalizacion).toEqual(["topografia", "transporte"]);
    expect(operacionEstructuralSchema.safeParse({ op: "localizacion", factores: ["clima"] }).success).toBe(false);
  });

  it("volver a armar lo conserva", () => {
    const previo = modeloCoherente();
    const fuentes = { proyecto: { municipios: ["Mistrató"] }, idea: null, formulacion: null, presupuesto: null };
    const rearmado = armarModelo(fuentes, previo, AHORA, () => `id-${++n}`);
    expect(rearmado.identificacion.participantes).toEqual(previo.identificacion.participantes);
    expect(rearmado.identificacion.poblacion.caracteristicas).toEqual(previo.identificacion.poblacion.caracteristicas);
    expect(rearmado.identificacion.indicadoresObjetivo).toEqual(previo.identificacion.indicadoresObjetivo);
    expect(rearmado.programacion.indicadoresGestion).toEqual(previo.programacion.indicadoresGestion);
    expect(rearmado.preparacion).toMatchObject({ analisisTecnico: previo.preparacion.analisisTecnico, factoresLocalizacion: previo.preparacion.factoresLocalizacion });
    expect(rearmado.sitios[0].coordenadas).toEqual([5.297, -75.883]);
  });

  it("Hugo lo lee con sus ids", () => {
    const texto = textoModelo(modeloCoherente(), []);
    for (const parte of ["[comunidad] Comunidad educativa (Otro, beneficiario)", "[femenino] Femenino: 52", "[mide-objetivo]", "código 9900G054", "coordenadas 5.297, -75.883", "Supuesto: La vía está abierta", "Cercanía a la población objetivo"]) {
      expect(texto).toContain(parte);
    }
    expect(textoModelo(anterior(), [])).toContain("Indicadores de gestión:\n- (ninguno)");
  });
});
