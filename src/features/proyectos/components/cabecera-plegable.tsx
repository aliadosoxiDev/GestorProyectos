"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Recorrido del gesto (en píxeles de rueda o toque) que consume la cabecera.
// Primero se pliegan los datos y, ya casi ocultos, el título se achica.
const RECORRIDO = 240;
const FIN_DATOS = 140;
const INICIO_TITULO = 100;

const acotar = (valor: number) => Math.min(1, Math.max(0, valor));
const mezclar = (desde: number, hasta: number, t: number) => desde + (hasta - desde) * t;

/** El primer ancestro que de verdad se desplaza: cambia según el ancho de pantalla. */
function contenedorConScroll(elemento: HTMLElement) {
  for (let actual = elemento.parentElement; actual; actual = actual.parentElement) {
    const overflow = getComputedStyle(actual).overflowY;
    if (overflow === "auto" || overflow === "scroll") return actual;
  }
  return null;
}

/**
 * Cabecera fija arriba que se pliega con el gesto de desplazamiento. Mientras el
 * contenido está al inicio, la rueda, el toque o el teclado contraen primero la
 * cabecera y el contenido solo se mueve cuando ya quedó solo el título. Al volver
 * arriba, el gesto inverso la abre. El avance se suaviza para que no dé saltos.
 */
export function CabeceraPlegable({
  titulo,
  acciones,
  detalle,
  pie,
}: {
  titulo: ReactNode;
  acciones: ReactNode;
  detalle: ReactNode;
  /** Va debajo de todo y no se pliega, p. ej. la barra de etapas. */
  pie?: ReactNode;
}) {
  const cabeceraRef = useRef<HTMLElement>(null);
  const marcoRef = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLDivElement>(null);
  const detalleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cabecera = cabeceraRef.current;
    const marco = marcoRef.current;
    const titulo = tituloRef.current;
    const detalle = detalleRef.current;
    if (!cabecera || !marco || !titulo || !detalle) return;

    const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scroller = contenedorConScroll(cabecera);
    let avance = scroller && scroller.scrollTop > 0 ? RECORRIDO : 0;
    let destino = avance;
    let ultimoTiempo = 0;
    let cuadro = 0;
    let toqueX = 0;
    let toqueY = 0;

    // El canal de la barra de scroll queda fuera de lo que pinta la cabecera y
    // mostraría el fondo gris a su lado. Se pinta una franja del mismo color y alto
    // en el fondo del contenedor, que no se desplaza con el contenido (ver
    // `.canal-cabecera` en globals.css).
    const pintarCanal = () => {
      if (!scroller) return;
      scroller.classList.add("canal-cabecera");
      scroller.style.setProperty("--alto-cabecera", `${cabecera.offsetHeight}px`);
    };
    const limpiarCanal = () => {
      if (!scroller) return;
      scroller.classList.remove("canal-cabecera");
      scroller.style.removeProperty("--alto-cabecera");
    };

    const pintar = () => {
      const datos = 1 - acotar(avance / FIN_DATOS);
      const plegado = acotar((avance - INICIO_TITULO) / (RECORRIDO - INICIO_TITULO));

      // Todas las medidas se leen antes de escribir estilos: leer después de
      // escribir obliga al navegador a recalcular el diseño de la página entera
      // en mitad del cuadro, y con mucho contenido debajo eso frena la animación.
      const contenidoDetalle = detalle.firstElementChild as HTMLElement | null;
      const contenidoTitulo = titulo.firstElementChild as HTMLElement | null;
      const altoDetalle = contenidoDetalle?.getBoundingClientRect().height ?? 0;
      const altoTituloMedido = contenidoTitulo?.getBoundingClientRect().height;
      detalle.style.maxHeight = datos === 1 ? "" : `${altoDetalle * datos}px`;
      detalle.style.overflow = datos < 1 ? "hidden" : "";
      detalle.style.opacity = String(datos);
      if (contenidoDetalle) {
        contenidoDetalle.style.transformOrigin = "50% 0";
        contenidoDetalle.style.transform =
          datos === 1 || movimientoReducido.matches ? "" : `translateY(${-10 * (1 - datos)}px) scale(${0.985 + 0.015 * datos})`;
      }
      detalle.inert = datos === 0;

      // El título baja de tamaño y se recorta hasta una sola línea.
      const linea = mezclar(32, 26, plegado);
      titulo.style.fontSize = `${mezclar(24, 18, plegado)}px`;
      titulo.style.lineHeight = `${linea}px`;
      const altoTitulo = altoTituloMedido ?? linea;
      titulo.style.maxHeight = plegado === 0 ? "" : `${mezclar(altoTitulo, linea, plegado)}px`;
      cabecera.dataset.plegada = String(plegado === 1);

      marco.style.paddingTop = `${mezclar(24, 12, plegado)}px`;
      marco.style.paddingBottom = `${mezclar(20, 12, plegado)}px`;
      pintarCanal();
    };

    const actualizar = (tiempo = performance.now()) => {
      cuadro = 0;
      // Se usa el tiempo real transcurrido: si un cuadro tarda, la cabecera salta
      // a donde debía estar en vez de ir en cámara lenta.
      const dt = ultimoTiempo ? Math.min(0.5, (tiempo - ultimoTiempo) / 1000) : 1 / 60;
      ultimoTiempo = tiempo;
      avance += (destino - avance) * (movimientoReducido.matches ? 1 : 1 - Math.pow(0.85, dt * 60));
      if (Math.abs(destino - avance) < 0.2) avance = destino;
      pintar();
      if (avance !== destino) cuadro = requestAnimationFrame(actualizar);
      else ultimoTiempo = 0;
    };
    const programar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(actualizar);
    };

    const consumir = (delta: number, evento: Event) => {
      scroller ??= contenedorConScroll(cabecera);
      // Con un modal abierto el fondo está bloqueado: no se toca nada.
      if (!scroller || !delta || !evento.cancelable || document.body.hasAttribute("data-scroll-locked")) return;
      const objetivo = evento.target instanceof Element ? evento.target : null;
      if (!objetivo || !scroller.contains(objetivo) || scroller.scrollTop > 0) return;
      if (objetivo.closest('[role="dialog"], [role="listbox"], [role="menu"], textarea, select')) return;
      // Una lista interna que aún puede desplazarse en esa dirección se queda con el gesto.
      for (let elemento: Element | null = objetivo; elemento && elemento !== scroller; elemento = elemento.parentElement) {
        const overflow = getComputedStyle(elemento).overflowY;
        if (
          (overflow === "auto" || overflow === "scroll") &&
          elemento.scrollHeight > elemento.clientHeight + 1 &&
          (delta > 0 ? elemento.scrollTop + elemento.clientHeight < elemento.scrollHeight - 1 : elemento.scrollTop > 0)
        )
          return;
      }
      if ((delta > 0 && destino < RECORRIDO) || (delta < 0 && destino > 0)) {
        evento.preventDefault();
        destino = Math.min(RECORRIDO, Math.max(0, destino + delta));
        programar();
      }
    };

    const alRueda = (evento: WheelEvent) => {
      if (evento.ctrlKey || Math.abs(evento.deltaX) > Math.abs(evento.deltaY)) return;
      consumir(evento.deltaY * (evento.deltaMode === 1 ? 16 : evento.deltaMode === 2 ? window.innerHeight : 1), evento);
    };
    const alInicioToque = (evento: TouchEvent) => {
      toqueX = evento.touches[0]?.clientX ?? 0;
      toqueY = evento.touches[0]?.clientY ?? 0;
    };
    const alMoverToque = (evento: TouchEvent) => {
      if (evento.touches.length !== 1) return;
      const { clientX, clientY } = evento.touches[0];
      if (Math.abs(clientX - toqueX) > Math.abs(clientY - toqueY)) return;
      consumir(toqueY - clientY, evento);
      toqueY = clientY;
    };
    const alTeclado = (evento: KeyboardEvent) => {
      if (evento.target instanceof Element && evento.target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
      const delta =
        evento.key === "ArrowDown"
          ? 40
          : evento.key === "ArrowUp"
            ? -40
            : evento.key === "PageDown" || (evento.key === " " && !evento.shiftKey)
              ? 100
              : evento.key === "PageUp" || (evento.key === " " && evento.shiftKey)
                ? -100
                : 0;
      consumir(delta, evento);
    };
    // Si el contenido se mueve por otra vía (barra de scroll, un salto a un ancla),
    // la cabecera se pliega del todo para no tapar lo que se ve.
    const alDesplazar = (evento: Event) => {
      if (!scroller || evento.target !== scroller || scroller.scrollTop === 0 || destino === RECORRIDO) return;
      destino = RECORRIDO;
      programar();
    };
    // Al cambiar el ancho puede cambiar quién se desplaza y el alto de los datos.
    // Solo el ancho: el alto cambia en cada cuadro del pliegue y repintar aquí
    // duplicaría el trabajo de toda la animación.
    let anchoPrevio = -1;
    const observador = new ResizeObserver(([entrada]) => {
      const ancho = entrada?.contentRect.width ?? 0;
      if (ancho === anchoPrevio) return;
      anchoPrevio = ancho;
      limpiarCanal();
      scroller = contenedorConScroll(cabecera);
      pintar();
    });
    observador.observe(marco);

    pintar();
    window.addEventListener("wheel", alRueda, { passive: false });
    window.addEventListener("touchstart", alInicioToque, { passive: true });
    window.addEventListener("touchmove", alMoverToque, { passive: false });
    window.addEventListener("keydown", alTeclado);
    document.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    return () => {
      window.removeEventListener("wheel", alRueda);
      window.removeEventListener("touchstart", alInicioToque);
      window.removeEventListener("touchmove", alMoverToque);
      window.removeEventListener("keydown", alTeclado);
      document.removeEventListener("scroll", alDesplazar, { capture: true });
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      limpiarCanal();
    };
  }, []);

  return (
    <header
      ref={cabeceraRef}
      className="group/cabecera sticky top-0 z-20 -mx-6 -mt-8 border-b border-slate-200 bg-white lg:m-0 dark:border-white/10 dark:bg-[#101622]"
    >
      <div ref={marcoRef} className="mx-auto flex w-full max-w-5xl items-start justify-between gap-4 px-6 pt-6 pb-5">
        <div className="min-w-0 flex-1">
          <div ref={tituloRef} className="overflow-hidden text-2xl group-data-[plegada=true]/cabecera:[&_.fold-text]:inline group-data-[plegada=true]/cabecera:[&_.fold-text]:whitespace-nowrap group-data-[plegada=true]/cabecera:[&_h1]:truncate">
            <div>{titulo}</div>
          </div>
          <div ref={detalleRef}>
            <div>{detalle}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-x-2">{acciones}</div>
      </div>
      {pie && <div className="mx-auto w-full max-w-5xl px-6">{pie}</div>}
    </header>
  );
}
