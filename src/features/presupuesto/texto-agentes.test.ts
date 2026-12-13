import { describe, expect, it } from "vitest";
import { cronogramaCompleto, partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";
import { duracionDelCronograma, origenCifra, textoPresupuesto } from "./texto-agentes";

const datos = { presupuesto: presupuestoCompleto, cronograma: cronogramaCompleto, opcion: "fiducia", fase: "factibilidad" } as const;

describe("textoPresupuesto", () => {
  it("da las cifras del cálculo, en números y en letras, y la duración del cronograma", () => {
    const texto = textoPresupuesto(datos);
    const calculado = calcularPresupuesto(presupuestoCompleto);
    expect(texto.startsWith(`Valor total del proyecto: ${pesos(calculado.total)} (trescientos cuarenta y siete millones `)).toBe(true);
    expect(texto).toContain("Duración del proyecto según el cronograma: 10 meses.");
    expect(texto).toContain(`1. Dotación TIC: ${pesos(calculado.componentes[0].subtotal)}`);
    expect(texto).toContain(`Total costos directos: ${pesos(calculado.costosDirectos)}`);
    expect(texto).toContain("El código no encontró cifras pendientes");
  });

  it("dice de dónde sale cada cifra y qué falta", () => {
    const sinSoporte = {
      ...presupuestoCompleto,
      componentes: [
        {
          id: "c1",
          nombre: "Dotación TIC",
          partidas: [
            partida({ fuentePrecio: { origen: "calculado", referencia: "https://tienda.example/portatil", fecha: "2026-12-12" } }),
            partida({ id: "p3", concepto: "Tableta", valorUnitario: null, fuentePrecio: null }),
          ],
        },
      ],
    };
    const texto = textoPresupuesto({ ...datos, presupuesto: sinSoporte });
    expect(texto).toContain("Precio: la calculó Hugo (https://tienda.example/portatil).");
    expect(texto).toContain("Cantidad: del expediente (Estudio de necesidades.pdf, pág. 4).");
    expect(texto).toContain("1.2 Tableta. 40 Unidad sin precio. Total por confirmar, faltan cifras.");
    // Sin el precio que falta, la suma no es el total: no se da como si lo fuera.
    expect(texto).toMatch(/^Valor total del proyecto: por confirmar\. Sin las cifras que faltan, la suma da \$/);
    expect(texto).toContain("1. Dotación TIC: por confirmar, faltan cifras\n");
    expect(texto).toContain('- [alta] Falta el valor unitario de "Tableta".');
    expect(texto).toContain("- [media] El precio de \"Portátil\" lo calculó Hugo.");
  });

  it("muestra el cronograma por etapas con los meses de la plantilla", () => {
    const texto = textoPresupuesto(datos);
    expect(texto).toContain("Preparación:\n- Contrato de fiducia (Contribuyente): mes 0 a mes 0, 3 semanas.");
    expect(texto).toContain("- Talleres (Operador): mes 6 a mes 7, 6 semanas. Componente: Formación docente.");
    expect(textoPresupuesto({ ...datos, cronograma: null })).toContain("No hay cronograma.");
  });
});

describe("origenCifra y duracionDelCronograma", () => {
  it("distingue lo estimado sin soporte y lo que escribió el equipo", () => {
    expect(origenCifra({ origen: "calculado", referencia: null, fecha: null })).toBe("la estimó Hugo, sin soporte");
    expect(origenCifra({ origen: "equipo", referencia: "Paula", fecha: "2026-12-12" })).toBe("la escribió el equipo");
    expect(origenCifra(null)).toBe("sin fuente");
  });

  it("cuenta la duración desde la primera semana hasta la última", () => {
    expect(duracionDelCronograma(cronogramaCompleto)).toBe(10);
    expect(duracionDelCronograma({ actividades: [] })).toBeNull();
    expect(duracionDelCronograma(null)).toBeNull();
  });
});
