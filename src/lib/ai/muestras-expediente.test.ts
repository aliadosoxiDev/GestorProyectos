import { expect, it } from "vitest";
import { muestrasExpediente } from "./muestras-expediente";

it("encuentra la evidencia del último lote de 222 soportes sin mezclar documentos", () => {
  const fuentes = Array.from({ length: 222 }, (_, indice) => ({
    indice, limite: 4050, texto: "Introducción\n" + "antecedentes ".repeat(950) +
      (indice === 221 ? "\n[Página 99]\nGarantía bancaria vigente hasta enero de 2027." : ""),
  }));
  const muestras = muestrasExpediente(fuentes, [{ codigo: "R02", consulta: "garantía bancaria" }]);
  expect([...muestras.keys()]).toEqual([221]);
  expect(muestras.get(221)).toContain("página 99");
  expect(muestras.get(221)).toContain("enero de 2027");
  expect(muestras.get(221)!.length).toBeLessThanOrEqual(4050);
});
