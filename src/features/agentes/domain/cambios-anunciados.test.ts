import { describe, expect, it } from "vitest";
import { anunciaCambios } from "./cambios-anunciados";

describe("anunciaCambios", () => {
  it.each([
    "Ya tengo lo que hay en el expediente. Aplico los cambios al modelo.",
    "Listo, guardé los cambios en el modelo.",
    "Guardado. Resolví con lo que hay en el expediente.",
    "Listo, dejé el modelo más completo. Cambios guardados (se pueden deshacer):",
    "Actualicé la meta del indicador a 14.",
  ])("reconoce «%s»", (texto) => expect(anunciaCambios(texto)).toBe(true));

  it.each([
    "No guardé cambios: falta la cifra de población.",
    "¿Aplico los cambios al modelo?",
    "Puedo aplicar estos cambios si me confirmas.",
    "Si confirmas, actualizo el modelo.",
    "En el mensaje anterior actualicé el modelo.",
    "La meta del indicador es 14, según el plan de uso.",
    "El presupuesto suma $2.723.910.000 con IVA.",
  ])("no confunde «%s»", (texto) => expect(anunciaCambios(texto)).toBe(false));
});
