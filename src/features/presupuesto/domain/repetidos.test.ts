import { describe, expect, it } from "vitest";
import type { PartidaPresupuesto } from "@/db/schema";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { observacionPosiblesRepetidos, observacionRepetidos, quitarRepetidos } from "./repetidos";

const aula = partida({ id: "aula", concepto: "Aula móvil (equipos, plataforma y formación)", cantidad: 378, valorUnitario: 19_274_567, aplicaIva: false });
const formacion = partida({ id: "formacion", concepto: "Formación docente, 20 horas", cantidad: 378, valorUnitario: 2_800_000, aplicaIva: false });
const con = (...grupos: PartidaPresupuesto[][]) => ({ ...presupuestoCompleto, componentes: grupos.map((partidas, i) => ({ id: `c${i}`, nombre: `C${i}`, partidas })) });
const ids = (r: ReturnType<typeof quitarRepetidos>) => r.presupuesto.componentes.map((c) => c.partidas.map((p) => p.id));

describe("quitarRepetidos", () => {
  it("no suma el servicio que ya trae el paquete, conserva el producto y lo dice con su valor", () => {
    const r = quitarRepetidos(con([aula], [formacion]), [{ item: "formacion", paquete: "aula" }]);
    expect(ids(r)).toEqual([["aula"], []]);
    expect(ids(quitarRepetidos(con([aula], [formacion]), [{ item: "aula", paquete: "aula" }, { item: "formacion", paquete: "aula" }]))).toEqual([["aula"], []]);
    expect(observacionRepetidos(r.repetidos)[0]).toMatch(/^"Formación docente" no se suma.*"Aula móvil"\. Aparte serían.*1\.058\.400\.000/);
  });

  it("solo quita lo que el paquete nombra, también por lo que les falta a las ofertas parciales", () => {
    const moto = partida({ id: "moto", concepto: "Motoniveladora", cantidad: 1, valorUnitario: 1_092_000_000 });
    const retro = partida({ id: "retro", concepto: "Retroexcavadora cargadora", cantidad: 1, valorUnitario: 448_949_580 });
    expect(quitarRepetidos(con([moto, retro]), [{ item: "retro", paquete: "moto" }]).repetidos).toEqual([]);
    expect(observacionPosiblesRepetidos(con([moto, retro]))).toEqual([]);
    expect(observacionPosiblesRepetidos(con([aula], [formacion]))).toHaveLength(1);
    const planes = ["Plan de manejo ambiental", "Plan de gestión integral de obra", "Plan de manejo de tránsito"];
    expect(observacionPosiblesRepetidos(con(planes.map((concepto, i) => partida({ id: concepto, concepto, cantidad: 1, valorUnitario: 12_000_000 - i }))))).toEqual([]);

    const sinDecirlo = { ...aula, concepto: "Aula móvil" };
    const proceso = { ...formacion, concepto: "Proceso de apropiación, 20 horas" };
    const oferta = { id: "q", proveedor: "AZ", valorUnitario: 1, aplicaIva: true, cumple: false, motivo: "Solo equipos. No incluye formación", referencia: "AZ.pdf" };
    const caso = (paquete: PartidaPresupuesto) => ({ ...con([paquete], [proceso]), componentes: [{ id: "a", nombre: "Equipos", partidas: [paquete] }, { id: "b", nombre: "Formación docente", partidas: [proceso] }] });
    const par = [{ item: "formacion", paquete: "aula" }];
    expect(quitarRepetidos(caso(sinDecirlo), par).repetidos).toEqual([]);
    expect(quitarRepetidos(caso({ ...sinDecirlo, cotizaciones: [oferta] }), par).repetidos).toHaveLength(1);
  });

  it("quita lo que prueba el desglose aunque no lo nombre, y avisa si Hugo advierte la repetición", () => {
    const simple = { ...aula, concepto: "Aula móvil" };
    const p = con([simple], [formacion]);
    expect(quitarRepetidos(p, [{ item: "formacion", paquete: "aula", probado: true }]).repetidos).toHaveLength(1);
    expect(observacionPosiblesRepetidos(p)).toEqual([]);
    expect(observacionPosiblesRepetidos(p, ["La formación del ITM no debe sumarse de nuevo si se contrata el paquete del aula."])).toHaveLength(1);
    expect(observacionPosiblesRepetidos(p, ["El aula se entrega antes de la formación."])).toEqual([]);
  });

  it("no quita nada si el par no se sostiene", () => {
    const igual = (pares: { item: string; paquete: string }[], ...grupos: PartidaPresupuesto[][]) => expect(quitarRepetidos(con(...grupos), pares).repetidos).toEqual([]);
    igual([{ item: "formacion", paquete: "no-existe" }], [aula], [formacion]);
    igual([{ item: "aula", paquete: "aula" }], [aula]);
    // Al revés: el paquete no puede costar menos que su parte.
    igual([{ item: "aula", paquete: "formacion" }], [aula], [formacion]);
    igual([{ item: "aula", paquete: "formacion" }, { item: "formacion", paquete: "aula" }], [aula], [formacion]);
    igual([{ item: "formacion", paquete: "aula" }], [aula], [{ ...formacion, llevaAiu: true }]);
  });
});
