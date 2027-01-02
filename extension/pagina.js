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
      const valor = condicion();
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

  function escribir(campo, valor) {
    if (campo.disabled || campo.readOnly) throw new Freno(`El campo «${campo.title || campo.id}» no se puede editar.`);
    if (campo.maxLength > 0 && valor.length > campo.maxLength) {
      throw new Freno(`«${valor.slice(0, 40)}…» tiene ${valor.length} caracteres y el campo recibe ${campo.maxLength}.`);
    }
    campo.focus();
    campo.value = valor;
    for (const tipo of ["input", "keyup", "change", "blur"]) avisar(campo, tipo);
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

  Object.assign(C, { Freno, esperar, hasta, seVe, visibles, boton, avisar, escribir, enter, ventanaDeAviso, nombreDelProyecto });
})();
