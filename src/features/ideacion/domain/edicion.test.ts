import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import type { MensajeIdea, PerfilIdea } from "@/db/schema";
import {
  ajusteDesdeCambios,
  aplicarOperaciones,
  camposEditados,
  etiquetaCambio,
  revertirEdicion,
  soloCambiaNombre,
  sumarCambios,
  type CambioPedido,
  type ContextoEdicion,
  type OperacionFicha,
} from "./edicion";

const sinFuentes: ContextoEdicion = { urls: [], documentos: [] };

/** Solo reescrituras de texto, como las de antes de las operaciones. */
const aplicarCambios = (perfil: PerfilIdea, pedidos: CambioPedido[]) =>
  aplicarOperaciones(perfil, pedidos.map((p) => ({ operacion: "reescribir" as const, ...p })), sinFuentes);

describe("aplicarOperaciones: reescribir", () => {
  it("reescribe campos de texto y guarda el antes y el después", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "  Sedes con daño estructural que las deja inservibles  " },
      { campo: "justificacion", indice: null, texto: "Reconstrucción por el sismo del 10 de agosto." },
    ]);
    expect(perfil.problema).toBe("Sedes con daño estructural que las deja inservibles");
    expect(perfil.clasificacion.justificacion).toBe("Reconstrucción por el sismo del 10 de agosto.");
    expect(perfil.objetivoGeneral).toBe(perfilBase.objetivoGeneral);
    expect(cambios).toEqual([
      { campo: "problema", indice: null, antes: perfilBase.problema, despues: "Sedes con daño estructural que las deja inservibles" },
      { campo: "justificacion", indice: null, antes: perfilBase.clasificacion.justificacion, despues: "Reconstrucción por el sismo del 10 de agosto." },
    ]);
  });

  it("reescribe un elemento de una lista por su posición desde 1", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "efectos", indice: 2, texto: "Hacinamiento en las sedes que reciben estudiantes" },
      { campo: "productos", indice: 1, texto: "Sedes reparadas y reforzadas" },
    ]);
    expect(perfil.efectos).toEqual([perfilBase.efectos[0], "Hacinamiento en las sedes que reciben estudiantes"]);
    expect(perfil.alternativa.productos).toEqual(["Sedes reparadas y reforzadas"]);
    expect(cambios.map((c) => etiquetaCambio(c.campo, c.indice))).toEqual(["Efecto 2", "Producto 1"]);
  });

  it("descarta posiciones que no existen, textos iguales, textos sin contenido y citas inválidas", () => {
    const { perfil, cambios, rechazos } = aplicarCambios(perfilBase, [
      { campo: "causas", indice: 5, texto: "Una causa nueva que no existe" },
      { campo: "causas", indice: null, texto: "Sin posición en una lista" },
      { campo: "nombre", indice: null, texto: perfilBase.nombre },
      { campo: "problema", indice: null, texto: "problema_central" },
      { campo: "objetivoGeneral", indice: null, texto: "Restablecer" },
      { campo: "nombre", indice: null, texto: "Reparación de sedes oficiales de Pereira [1]" },
      { campo: "problema", indice: null, texto: "Daño estructural en 165 colegios oficiales [4]" },
    ]);
    expect(cambios).toEqual([]);
    expect(perfil).toEqual(perfilBase);
    expect(rechazos.map((r) => r.motivo)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Nombre no lleva citas [n]"),
        expect.stringContaining("[4] no existe en fuentes"),
      ]),
    );
  });

  it("no pone un vínculo con la emergencia donde no lo había", () => {
    const { cambios } = aplicarCambios({ ...perfilBase, vinculoEmergencia: null }, [
      { campo: "vinculoEmergencia", indice: null, texto: "Responde a la ola invernal de 2026." },
    ]);
    expect(cambios).toEqual([]);
  });

  it("si un campo se reescribe dos veces, queda el último texto con el antes original", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "resumen", indice: null, texto: "Primera redacción del resumen nuevo." },
      { campo: "resumen", indice: null, texto: "Segunda redacción del resumen nuevo." },
    ]);
    expect(perfil.resumen).toBe("Segunda redacción del resumen nuevo.");
    expect(cambios).toEqual([{ campo: "resumen", indice: null, antes: perfilBase.resumen, despues: "Segunda redacción del resumen nuevo." }]);
  });
});

describe("aplicarOperaciones: listas, valores y fuentes", () => {
  const contexto: ContextoEdicion = { urls: ["https://dane.gov.co/mocoa"], documentos: ["Certificado de matrícula.pdf"] };
  const aplicar = (ops: OperacionFicha[], perfil: PerfilIdea = perfilBase) => aplicarOperaciones(perfil, ops, contexto);

  it("agrega una causa al final y avisa que falta su objetivo", () => {
    const { perfil, cambios, rechazos, avisos } = aplicar([{ operacion: "agregar", campo: "causas", texto: "Vías de acceso cerradas por el sismo" }]);
    expect(perfil.causas).toEqual([...perfilBase.causas, "Vías de acceso cerradas por el sismo"]);
    expect(cambios).toEqual([{ campo: "causas", indice: 3, antes: "", despues: "Vías de acceso cerradas por el sismo", operacion: "agregar" }]);
    expect(rechazos).toEqual([]);
    expect(avisos.join(" ")).toContain("objetivo específico");
  });

  it("rechaza lo que la plantilla no admite: repetidos, sin contenido, pasar el tope o quedar bajo el mínimo", () => {
    const llena = { ...perfilBase, causas: ["Causa uno del problema", "Causa dos del problema", "Causa tres del problema", "Causa cuatro del problema", "Causa cinco del problema"] };
    const { rechazos, cambios } = aplicar(
      [
        { operacion: "agregar", campo: "causas", texto: "Causa uno del problema" },
        { operacion: "agregar", campo: "causas", texto: "Otra causa distinta del problema" },
        { operacion: "agregar", campo: "efectos", texto: "null" },
        { operacion: "quitar", campo: "productos", indice: 1 },
        { operacion: "quitar", campo: "efectos", indice: 7 },
      ],
      llena,
    );
    expect(cambios).toEqual([]);
    expect(rechazos.map((r) => r.n)).toEqual([1, 2, 3, 4, 5]);
  });

  it("quita un elemento y lo guarda para poder devolverlo", () => {
    const conMas = { ...perfilBase, causas: [...perfilBase.causas, "Vías de acceso cerradas por el sismo"] };
    const { perfil, cambios } = aplicar([{ operacion: "quitar", campo: "causas", indice: 1 }], conMas);
    expect(perfil.causas).toEqual(conMas.causas.slice(1));
    expect(cambios).toEqual([{ campo: "causas", indice: 1, antes: conMas.causas[0], despues: "", operacion: "quitar" }]);
    expect(etiquetaCambio(cambios[0].campo, cambios[0].indice, cambios[0].operacion)).toBe("Causa 1 (quitada)");
  });

  it("pone la cifra de población solo con una fuente que Hugo pudo consultar", () => {
    const sinFuente = aplicar([{ operacion: "cifraPoblacion", cantidad: 1200, fuente: null }]);
    expect(sinFuente.rechazos).toHaveLength(1);
    const inventada = aplicar([{ operacion: "cifraPoblacion", cantidad: 1200, fuente: "DANE, https://otra.gov.co/x" }]);
    expect(inventada.rechazos[0].motivo).toContain("https://otra.gov.co/x");
    const buena = aplicar([{ operacion: "cifraPoblacion", cantidad: 1200, fuente: "DANE, https://dane.gov.co/mocoa" }]);
    expect(buena.perfil.poblacion).toEqual({ ...perfilBase.poblacion, cantidad: 1200, fuente: "DANE, https://dane.gov.co/mocoa" });
    expect(buena.cambios[0]).toMatchObject({ campo: "poblacionCifra", antes: "Sin cifra", valorAntes: { cantidad: null, fuente: null } });
    expect(buena.avisos.join(" ")).toContain("agregarFuente");
  });

  it("cambia el costo con su base y rechaza un rango sin valor", () => {
    expect(aplicar([{ operacion: "costo", rango: "$0", base: "Proyectos similares de la región" }]).rechazos).toHaveLength(1);
    const { perfil } = aplicar([{ operacion: "costo", rango: "$3.000 a $4.000 millones", base: "Tres proyectos similares de 2025" }]);
    expect(perfil.costoEstimado).toEqual({ rango: "$3.000 a $4.000 millones", base: "Tres proyectos similares de 2025" });
    expect(aplicar([{ operacion: "costo", rango: null, base: null }]).perfil.costoEstimado).toBeNull();
  });

  it("agrega una fuente solo si su URL o su documento se pueden comprobar", () => {
    const fuente = (url: string | null, documento: string | null): OperacionFicha => ({
      operacion: "agregarFuente",
      titulo: "Matrícula",
      url,
      documento,
      aporta: "Número de estudiantes matriculados en 2025",
    });
    const { perfil, rechazos } = aplicar([
      fuente("https://dane.gov.co/mocoa#tabla", null),
      fuente("https://inventada.gov.co", null),
      fuente(null, "certificado de matrícula.pdf"),
      fuente(null, "Otro documento.pdf"),
    ]);
    expect(perfil.fuentes).toHaveLength(perfilBase.fuentes.length + 2);
    expect(rechazos.map((r) => r.n)).toEqual([2, 4]);
  });

  it("agrega alineación y soportes completos, sin repetir soportes", () => {
    const { perfil, rechazos } = aplicar([
      { operacion: "agregarAlineacion", instrumento: "Plan de Desarrollo de Pereira", como: "Meta de sedes educativas seguras" },
      { operacion: "agregarSoporte", documento: "Certificado de uso del suelo", expide: "Secretaría de Planeación", motivo: "Lo pide el Anexo 1 para obras" },
      { operacion: "agregarSoporte", documento: "certificado de uso del suelo", expide: "Planeación", motivo: "Lo pide el Anexo 1 para obras" },
    ]);
    expect(perfil.alineacion).toHaveLength(1);
    expect(perfil.soportes).toHaveLength(1);
    expect(rechazos.map((r) => r.n)).toEqual([3]);
  });

  it("al quitar una fuente renumera las citas de las que seguían y no quita una que siga citada", () => {
    const fuente = (titulo: string) => ({ titulo, url: null, documento: `${titulo}.pdf`, aporta: `Dato de ${titulo}` });
    const conCitas: PerfilIdea = {
      ...perfilBase,
      problema: "Daño en 165 colegios [1] y 58.000 estudiantes afectados [3].",
      causas: ["Sismo de 7,4 Mw [1, 3]", "Falta de recursos municipales"],
      fuentes: [fuente("UNGRD"), fuente("Alcaldía"), fuente("DANE")],
    };

    const { perfil, rechazos, avisos } = aplicar([{ operacion: "quitar", campo: "fuentes", indice: 2 }], conCitas);
    expect(rechazos).toEqual([]);
    expect(perfil.fuentes.map((f) => f.titulo)).toEqual(["UNGRD", "DANE"]);
    expect(perfil.problema).toBe("Daño en 165 colegios [1] y 58.000 estudiantes afectados [2].");
    expect(perfil.causas[0]).toBe("Sismo de 7,4 Mw [1, 2]");
    expect(avisos.join(" ")).toContain("renumeraron");

    const citada = aplicar([{ operacion: "quitar", campo: "fuentes", indice: 3 }], conCitas);
    expect(citada.perfil).toEqual(conCitas);
    expect(citada.rechazos[0].motivo).toContain("Problema central y Causa 1");
  });

  it("no pone un vínculo con la emergencia donde no lo había y lo dice", () => {
    const { rechazos } = aplicar([{ operacion: "reescribir", campo: "vinculoEmergencia", indice: null, texto: "Responde a la ola invernal de 2026." }], {
      ...perfilBase,
      vinculoEmergencia: null,
    });
    expect(rechazos[0].motivo).toContain("ajuste");
  });
});

describe("sumarCambios", () => {
  it("une dos cambios del mismo campo y quita el que volvió a como estaba", () => {
    const primero = aplicarCambios(perfilBase, [{ campo: "resumen", indice: null, texto: "Primera redacción del resumen nuevo." }]);
    const segundo = aplicarCambios(primero.perfil, [{ campo: "resumen", indice: null, texto: "Segunda redacción del resumen nuevo." }]);
    expect(sumarCambios(primero.cambios, segundo.cambios)).toEqual([
      { campo: "resumen", indice: null, antes: perfilBase.resumen, despues: "Segunda redacción del resumen nuevo." },
    ]);
    const vuelta = aplicarCambios(primero.perfil, [{ campo: "resumen", indice: null, texto: perfilBase.resumen }]);
    expect(sumarCambios(primero.cambios, vuelta.cambios)).toEqual([]);
  });
});

describe("sumarCambios con listas", () => {
  it("un elemento agregado y quitado en el mismo turno no deja rastro", () => {
    const agregar = aplicarOperaciones(perfilBase, [{ operacion: "agregar", campo: "vacios", texto: "Falta el registro de la UNGRD" }], sinFuentes);
    const quitar = aplicarOperaciones(agregar.perfil, [{ operacion: "quitar", campo: "vacios", indice: 1 }], sinFuentes);
    expect(sumarCambios(agregar.cambios, quitar.cambios)).toEqual([]);
    expect(quitar.perfil).toEqual(perfilBase);
  });
});

describe("ajusteDesdeCambios", () => {
  it("pide usar los textos tal cual en la nueva versión", () => {
    const texto = ajusteDesdeCambios([
      { campo: "causas", indice: 1, antes: "a", despues: "Daño estructural de las sedes" },
      { campo: "efectos", indice: 3, antes: "", despues: "Más deserción", operacion: "agregar" },
      { campo: "productos", indice: 2, antes: "Dotación", despues: "", operacion: "quitar" },
    ]);
    expect(texto).toContain("tal cual");
    expect(texto).toContain("- Causa 1: «Daño estructural de las sedes»");
    expect(texto).toContain("- Agrega en Efecto 3: «Más deserción»");
    expect(texto).toContain("- Quita Producto 2: «Dotación»");
  });
});

describe("revertirEdicion", () => {
  it("devuelve cada campo a su texto anterior", () => {
    const { perfil: editado, cambios } = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "Sedes con daño estructural que las deja inservibles" },
      { campo: "causas", indice: 2, texto: "El municipio no tiene recursos para repararlas" },
    ]);
    const { perfil, revertidos } = revertirEdicion(editado, cambios);
    expect(perfil).toEqual(perfilBase);
    expect(revertidos).toEqual(cambios);
  });

  it("no toca un campo que se volvió a cambiar después", () => {
    const primera = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "Sedes con daño estructural que las deja inservibles" },
      { campo: "resumen", indice: null, texto: "Se reparan las sedes para que vuelvan las clases." },
    ]);
    const segunda = aplicarCambios(primera.perfil, [{ campo: "problema", indice: null, texto: "Sedes inseguras para las clases presenciales" }]);
    const { perfil, revertidos } = revertirEdicion(segunda.perfil, primera.cambios);
    expect(perfil.problema).toBe("Sedes inseguras para las clases presenciales");
    expect(perfil.resumen).toBe(perfilBase.resumen);
    expect(revertidos.map((c) => c.campo)).toEqual(["resumen"]);
  });
});

describe("revertirEdicion con operaciones", () => {
  it("deshace agregar, quitar, valores y fuentes aunque las posiciones se hayan movido", () => {
    const contexto: ContextoEdicion = { urls: ["https://dane.gov.co/mocoa"], documentos: [] };
    const conMas = { ...perfilBase, causas: [...perfilBase.causas, "Vías de acceso cerradas por el sismo"] };
    const { perfil: editado, cambios } = aplicarOperaciones(
      conMas,
      [
        { operacion: "agregar", campo: "efectos", texto: "Más deserción escolar en la zona" },
        { operacion: "quitar", campo: "causas", indice: 1 },
        { operacion: "cifraPoblacion", cantidad: 800, fuente: "https://dane.gov.co/mocoa" },
        { operacion: "agregarFuente", titulo: "DANE", url: "https://dane.gov.co/mocoa", documento: null, aporta: "Población de las sedes afectadas" },
        { operacion: "quitar", campo: "fuentes", indice: 1 },
      ],
      contexto,
    );
    const { perfil, revertidos } = revertirEdicion(editado, cambios);
    expect(perfil).toEqual(conMas);
    expect(revertidos).toEqual(cambios);
  });

  it("al deshacer devuelve la fuente quitada a su posición y sus citas vuelven a apuntarle", () => {
    const fuente = (titulo: string) => ({ titulo, url: null, documento: `${titulo}.pdf`, aporta: `Dato de ${titulo}` });
    const conCitas: PerfilIdea = {
      ...perfilBase,
      problema: "Daño en 165 colegios [1] y 58.000 estudiantes afectados [3].",
      fuentes: [fuente("UNGRD"), fuente("Alcaldía"), fuente("DANE")],
    };
    const contexto: ContextoEdicion = { urls: [], documentos: ["Censo.pdf"] };
    const { perfil: editado, cambios } = aplicarOperaciones(
      conCitas,
      [
        { operacion: "quitar", campo: "fuentes", indice: 2 },
        { operacion: "agregarFuente", ...fuente("Censo") },
        { operacion: "reescribir", campo: "resumen", indice: null, texto: "Se reparan las sedes de 58.000 estudiantes [3]." },
      ],
      contexto,
    );
    expect(editado.problema).toBe("Daño en 165 colegios [1] y 58.000 estudiantes afectados [2].");

    const { perfil, revertidos } = revertirEdicion(editado, cambios);
    expect(perfil).toEqual(conCitas);
    expect(revertidos).toEqual(cambios);

    // Si un texto que no se deshace cita la fuente agregada, esa fuente se queda.
    const parcial = revertirEdicion(editado, cambios.slice(0, 2));
    expect(parcial.perfil.fuentes.map((f) => f.titulo)).toEqual(["UNGRD", "Alcaldía", "DANE", "Censo"]);
    expect(parcial.perfil.resumen).toBe("Se reparan las sedes de 58.000 estudiantes [4].");
    expect(parcial.revertidos).toEqual(cambios.slice(0, 1));
  });

  it("no devuelve un valor que se volvió a cambiar después", () => {
    const contexto: ContextoEdicion = { urls: ["https://dane.gov.co/mocoa"], documentos: [] };
    const primera = aplicarOperaciones(perfilBase, [{ operacion: "cifraPoblacion", cantidad: 800, fuente: "https://dane.gov.co/mocoa" }], contexto);
    const segunda = aplicarOperaciones(primera.perfil, [{ operacion: "cifraPoblacion", cantidad: 900, fuente: "https://dane.gov.co/mocoa" }], contexto);
    const { perfil, revertidos } = revertirEdicion(segunda.perfil, primera.cambios);
    expect(perfil.poblacion.cantidad).toBe(900);
    expect(revertidos).toEqual([]);
  });
});

describe("camposEditados", () => {
  const hugo = (edicion: MensajeIdea["edicion"], deshecha?: MensajeIdea["deshecha"]): MensajeIdea => ({
    id: crypto.randomUUID(),
    de: "hugo",
    texto: "Listo.",
    en: "2026-12-10T17:00:00Z",
    autor: null,
    ajuste: null,
    edicion,
    deshecha,
  });

  it("lista los campos que siguen cambiados, sin repetir y sin los deshechos", () => {
    const conversacion = [
      hugo([{ campo: "problema", indice: null, antes: "a", despues: "b" }]),
      hugo([{ campo: "causas", indice: 2, antes: "a", despues: "b" }], { en: "2026-12-10T17:05:00Z", por: "u" }),
      hugo([
        { campo: "problema", indice: null, antes: "b", despues: "c" },
        { campo: "efectos", indice: 1, antes: "a", despues: "b" },
      ]),
    ];
    expect(camposEditados(conversacion)).toEqual(["Problema central", "Efecto 1"]);
  });

  it("cuenta desde la última validación hecha en el hilo", () => {
    const dictamen = { resumen: "Lista.", observaciones: [], pasa: true };
    const validado: MensajeIdea = {
      ...hugo([
        { campo: "problema", indice: null, antes: "a", despues: "b" },
        { campo: "resumen", indice: null, antes: "a", despues: "b" },
      ]),
      en: "2026-12-10T17:10:00Z",
      validacion: { dictamen, cambiosRevisados: 1 },
    };
    const conversacion = [
      hugo([{ campo: "nombre", indice: null, antes: "a", despues: "b" }]),
      hugo([{ campo: "causas", indice: 2, antes: "a", despues: "b" }], { en: "2026-12-10T17:20:00Z", por: "u" }),
      validado,
      hugo([{ campo: "efectos", indice: 3, antes: "", despues: "c", operacion: "agregar" }]),
    ];
    expect(camposEditados(conversacion)).toEqual(["Causa 2", "Resumen", "Efecto 3 (nueva)"]);
  });
});

describe("soloCambiaNombre", () => {
  it("reconoce un cambio que solo toca el nombre", () => {
    const renombrada = { ...perfilBase, nombre: "Otro nombre" };
    expect(soloCambiaNombre(perfilBase, renombrada)).toBe(true);
    expect(soloCambiaNombre(perfilBase, perfilBase)).toBe(false);
    expect(soloCambiaNombre(perfilBase, { ...renombrada, problema: "Otro problema" })).toBe(false);
  });
});

describe("corregirFuente", () => {
  const fuente = { titulo: "Certificado de afectación", url: null, documento: "Certificado.docx", aporta: "Certifica la afectación de 306 sedes" };
  const perfil = { ...perfilBase, fuentes: [fuente] };

  it("cambia título y aporte sin mover la posición ni el documento, y se puede deshacer", () => {
    const { perfil: nuevo, cambios } = aplicarOperaciones(
      perfil,
      [{ operacion: "corregirFuente", indice: 1, titulo: "Borrador del certificado", aporta: "Borrador sin firmar sobre 306 sedes" }],
      sinFuentes,
    );
    expect(nuevo.fuentes).toEqual([{ ...fuente, titulo: "Borrador del certificado", aporta: "Borrador sin firmar sobre 306 sedes" }]);
    expect(revertirEdicion(nuevo, cambios).perfil).toEqual(perfil);
  });

  it("rechaza una posición que no existe", () => {
    const r = aplicarOperaciones(perfil, [{ operacion: "corregirFuente", indice: 4, titulo: "Otro", aporta: "Otro dato de la idea" }], sinFuentes);
    expect(r.rechazos).toHaveLength(1);
  });
});
