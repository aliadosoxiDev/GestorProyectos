import { expect, it } from "vitest";
import { departamentoConsultable } from "@/lib/territorio";
import { GOBERNACIONES, condicionesCargo, digitoVerificacion, mesesDe, resumirHonorarios, informeHonorarios } from "./honorarios";

it("nombra las gobernaciones como la DIVIPOLA", () => {
  for (const departamento of Object.keys(GOBERNACIONES)) expect(departamentoConsultable(departamento).nombre).toBe(departamento);
});

it("calcula el dígito de verificación de la DIAN", () => {
  expect(digitoVerificacion(890399029)).toBe(5);
  expect(digitoVerificacion(892000148)).toBe(8);
  expect(digitoVerificacion(892115015)).toBe(1);
});

it("lee la duración en meses", () => {
  expect(mesesDe("6 Mes(es)")).toBe(6);
  expect(mesesDe("90 Dia(s)")).toBe(3);
  expect(mesesDe("1 Año(s)")).toBe(12);
  expect(mesesDe("No definido")).toBeNull();
});

it("arma condiciones por raíz, sin tildes ni caracteres fuera de letras y números", () => {
  expect(condicionesCargo("Trabajadora social")).toEqual([
    "upper(objeto_del_contrato) like '%TR_B_J_D_R%'",
    "upper(objeto_del_contrato) like '%S_C__L%'",
  ]);
  expect(condicionesCargo("ingeniero de obra")).toEqual([
    "upper(objeto_del_contrato) like '%ING_N__R%'",
    "upper(objeto_del_contrato) like '%OBRA%'",
  ]);
  expect(condicionesCargo("x'; drop")).toEqual(["upper(objeto_del_contrato) like '%DR_P%'"]);
});

it("resume por nivel con los escalones que más se repiten", () => {
  const filas = [
    ...Array.from({ length: 5 }, () => ({ nivel: "profesional" as const, mensual: 4_132_000, enMeses: true })),
    ...Array.from({ length: 3 }, () => ({ nivel: "profesional" as const, mensual: 3_716_000, enMeses: true })),
    { nivel: "profesional" as const, mensual: 3_900_000, enMeses: false },
  ];
  const [r] = resumirHonorarios(filas);
  expect(r).toMatchObject({ nivel: "profesional", contratos: 9, mediana: 4_132_000, frecuentes: [[4_132_000, 5], [3_716_000, 3]] });
});

it("entrega la tabla de la gobernación y los contratos del cargo sin datos del contratista", () => {
  const general = [
    ...Array.from({ length: 40 }, () => ({ v: "24792000", d: "6 Mes(es)", n: "profesional" as const })),
    { v: "500000", d: "10 Dia(s)", n: "apoyo" as const },
  ];
  const conCargo = [{
    ...general[0], id_contrato: "CO1.PCCNTR.1", fecha_de_firma: "2026-02-01T10:00:00.000",
    objeto_del_contrato: "PRESTACIÓN DE SERVICIOS PROFESIONALES COMO INGENIERO CIVIL", urlproceso: { url: "https://community.secop.gov.co/x" },
  }];
  const { texto } = informeHonorarios({ departamento: "Risaralda", desde: "2025-12-15", hasta: "2026-12-15", general, cargo: "ingeniero civil", conCargo });
  expect(texto).toContain("| Profesional | 40 | 4.132.000 | 4.132.000 | 4.132.000 | 4.132.000 (40) |");
  expect(texto).not.toContain("Apoyo a la gestión");
  expect(texto).toContain("Contratos cuyo objeto menciona ingeniero civil (1):");
  expect(texto).toContain("| CO1.PCCNTR.1 | 2026-02-01 | 6 Mes(es) | 24.792.000 | 4.132.000 |");
});

it("distingue una consulta general sin datos de una búsqueda por cargo", () => {
  const { texto, contratosConCargo } = informeHonorarios({
    departamento: "Risaralda", desde: "2025-12-15", hasta: "2026-12-15", general: [],
  });
  expect(contratosConCargo).toBeNull();
  expect(texto).toContain("Sin contratos válidos para estimar honorarios por nivel");
  expect(texto).not.toContain("| Nivel |");
});
