/**
 * Cómo se lee y se escribe en las pantallas de la MGA Web. Solo usa lo que se
 * ve: la extensión corre aparte del código de la página y no puede preguntarle
 * si terminó, así que cada espera mira un cambio en la pantalla.
 */
(() => {
  const C = globalThis.CargaMga;

  /** Algo no salió como se esperaba. Se para ahí y se cuenta con estas palabras. */
  class Freno extends Error {}

  const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));

  async function hasta(condicion, queSeEsperaba, ms = 8000) {
    const limite = Date.now() + ms;
    for (;;) {
      const valor = await condicion();
      if (valor) return valor;
      if (Date.now() > limite) throw new Freno(`La MGA no respondió: ${queSeEsperaba}.`);
      await esperar(40);
    }
  }

  const seVe = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const visibles = (selector, raiz = document) => [...raiz.querySelectorAll(selector)].filter(seVe);

  /** El botón visible con ese texto exacto. Cero o varios es un freno, no una adivinanza. */
  function boton(texto, raiz = document) {
    const encontrados = visibles("a, button", raiz).filter((b) => C.normalizar(b.innerText) === C.normalizar(texto));
    if (encontrados.length !== 1) throw new Freno(`Se esperaba un botón «${texto}» y hay ${encontrados.length}.`);
    return encontrados[0];
  }

  const avisar = (e, tipo) => e.dispatchEvent(new Event(tipo, { bubbles: true }));

  /** Los enlaces `javascript:` no los puede activar la extensión: los pulsa `mundo.js`, desde la página. */
  const pulsar = (e) => (/^javascript:/i.test(e.getAttribute("href") ?? "") ? avisar(e, "hugo-pulsar") : e.click());

  function escribir(campo, valor) {
    if (campo.disabled || campo.readOnly) throw new Freno(`El campo «${campo.title || campo.id}» no se puede editar.`);
    if (campo.maxLength > 0 && valor.length > campo.maxLength) {
      throw new Freno(`«${valor.slice(0, 40)}…» tiene ${valor.length} caracteres y el campo recibe ${campo.maxLength}.`);
    }
    campo.focus();
    campo.value = valor;
    for (const tipo of ["input", "keyup", "change", "blur"]) avisar(campo, tipo);
  }

  /** Lo escogido en una lista, o vacío si sigue en «Seleccione». */
  const elegida = (lista) => (lista.value ? lista.options[lista.selectedIndex].text.trim() : "");

  /**
   * Escoge en una lista como lo haría una persona. La MGA dibuja las suyas encima
   * de las del navegador: si solo se cambia el valor, la pantalla sigue en «Seleccione».
   * Espera la opción, porque unas listas se cargan según lo escogido en otra.
   */
  async function escoger(lista, texto) {
    const es = (t) => C.normalizar(t) === C.normalizar(texto);
    const opcion = await hasta(
      () => [...(lista.closest(".selectricWrapper")?.querySelectorAll(".selectricItems li") ?? [])].find((o) => es(o.textContent)),
      `ofrecer «${texto}» en ${lista.title || lista.id}`,
    );
    opcion.click();
    await hasta(() => es(elegida(lista)), `escoger «${texto}»`, 3000);
  }

  /** Las casillas de las tablas se cierran con Enter. */
  function enter(campo) {
    for (const tipo of ["keydown", "keypress", "keyup"]) {
      campo.dispatchEvent(new KeyboardEvent(tipo, { key: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
  }

  /** Lo que diga una ventana de aviso de la MGA. Se lee y no se cierra: lo decide la persona. */
  const ventanaDeAviso = () =>
    visibles(".ui-dialog")
      .map((v) => v.innerText.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(" ");

  const nombreDelProyecto = () => visibles(".projectName")[0]?.innerText.trim() ?? "";

  /** Lo que se sabe llenar, por el nombre de su capítulo en el archivo. Cada pantalla se agrega en su script. */
  C.pantallas = {};

  Object.assign(C, { Freno, esperar, hasta, seVe, visibles, boton, avisar, pulsar, escribir, elegida, escoger, enter, ventanaDeAviso, nombreDelProyecto });
})();
