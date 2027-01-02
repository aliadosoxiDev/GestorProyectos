/**
 * Lo único que corre junto al código de la MGA. Chrome no deja que una extensión
 * active los enlaces `javascript:`, y así son Adicionar y Seleccione en Nuevo
 * proyecto. `pagina.js` señala el enlace y aquí se pulsa.
 */
document.addEventListener("hugo-pulsar", (evento) => evento.target.click());
