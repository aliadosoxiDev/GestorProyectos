"use client";

import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ubicacionEn } from "../domain/escritorio";

// Recorrido del gesto (en píxeles de rueda o toque) que consume la cabecera.
// El detalle se oculta primero; luego el título completo hace cross-fade limpio
// hacia su versión de una sola línea sin cortar renglones a la mitad.
const RECORRIDO = 220;
const FIN_DETALLE = 120;
const INICIO_TITULO = 90;
const FIN_TITULO = 210;
const ESPERA_ASENTAR_MS = 150;
// Espacio arriba y abajo del marco en cada extremo del pliegue.
const RELLENO_ABIERTA = { arriba: 20, abajo: 16 };
const RELLENO_PLEGADA = { arriba: 11, abajo: 10 };

const acotar = (valor: number) => Math.min(1, Math.max(0, valor));
const mezclar = (desde: number, hasta: number, t: number) => desde + (hasta - desde) * t;
const suavizar = (t: number) => t * t * (3 - 2 * t);

/** El primer ancestro que de verdad se desplaza: cambia según el ancho de pantalla. */
function contenedorConScroll(elemento: HTMLElement) {
  for (let actual = elemento.parentElement; actual; actual = actual.parentElement) {
    const overflow = getComputedStyle(actual).overflowY;
    if (overflow === "auto" || overflow === "scroll") return actual;
  }
  return null;
}

/**
 * Cabecera fija arriba que se pliega con el gesto de desplazamiento o con el botón
 * de alternar. En la transición, el detalle se desvanece y colapsa primero; luego
 * el título expandido hace un fundido cruzado hacia el título de una línea con
 * elipsis real, sin recortar texto a la mitad en ningún fotograma. Dentro de una
 * carpeta empieza plegada, para dejarle el espacio a lo que se abrió.
 */
export function CabeceraPlegable({
  icono,
  titulo,
  tituloCompacto,
  acciones,
  detalle,
  pie,
}: {
  /** Elemento fijo a la izquierda del título (p. ej. selector de color). */
  icono?: ReactNode;
  /** Título completo que se muestra cuando la cabecera está extendida. */
  titulo: ReactNode;
  /** Texto plano de una sola línea con elipsis real para el estado contraído. */
  tituloCompacto: string;
  acciones: ReactNode;
  detalle: ReactNode;
  /** Va debajo de todo y no se pliega, p. ej. la ruta y el avance. */
  pie?: ReactNode;
}) {
  const cabeceraRef = useRef<HTMLElement>(null);
  const marcoRef = useRef<HTMLDivElement>(null);
  const filaRef = useRef<HTMLDivElement>(null);
  const tituloZonaRef = useRef<HTMLDivElement>(null);
  const tituloExpandidoRef = useRef<HTMLDivElement>(null);
  const tituloCompactoRef = useRef<HTMLButtonElement>(null);
  const detalleRef = useRef<HTMLDivElement>(null);
  const detalleContenidoRef = useRef<HTMLDivElement>(null);
  const alternarRef = useRef<(() => void) | null>(null);
  const plegarRef = useRef<((plegar: boolean) => void) | null>(null);
  const [plegada, setPlegada] = useState(false);
  const enCarpeta = ubicacionEn(usePathname()).carpeta !== null;

  useEffect(() => {
    const cabecera = cabeceraRef.current;
    const marco = marcoRef.current;
    const tituloZona = tituloZonaRef.current;
    const tituloExpandido = tituloExpandidoRef.current;
    const tituloCompactoEl = tituloCompactoRef.current;
    const detalleEl = detalleRef.current;
    const detalleContenido = detalleContenidoRef.current;
    if (!cabecera || !marco || !tituloZona || !tituloExpandido || !tituloCompactoEl || !detalleEl || !detalleContenido) {
      return;
    }

    const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scroller = contenedorConScroll(cabecera);
    let avance = scroller && scroller.scrollTop > 0 ? RECORRIDO : 0;
    let destino = avance;
    let ultimoTiempo = 0;
    let cuadro = 0;
    let temporizadorAsentar = 0;
    let cuadroSubir = 0;
    let toqueX = 0;
    let toqueY = 0;
    let ultimaPlegada = avance >= RECORRIDO * 0.85;
    let abriendoHaciaArriba = false;

    // Medidas cacheadas fuera del loop de animación para evitar reflow en cada cuadro.
    let altoDetalleMedido = detalleContenido.offsetHeight;
    let altoTituloMedido = tituloExpandido.offsetHeight;
    let altoCompactoMedido = Math.max(26, tituloCompactoEl.offsetHeight);

    const medir = () => {
      altoDetalleMedido = detalleContenido.offsetHeight;
      altoTituloMedido = tituloExpandido.offsetHeight;
      altoCompactoMedido = Math.max(26, tituloCompactoEl.offsetHeight);
    };

    // El canal de la barra de scroll queda fuera de lo que pinta la cabecera y
    // mostraría el fondo gris a su lado. Se pinta una franja del mismo color y alto
    // en el fondo del contenedor, que no se desplaza con el contenido (ver
    // `.canal-cabecera` en globals.css).
    const pintarCanal = () => {
      if (!scroller) return;
      scroller.classList.add("canal-cabecera");
      scroller.style.setProperty("--alto-cabecera", `${cabecera.offsetHeight}px`);
      // Esta sí se hereda: es donde se pegan las cabeceras del contenido. Es siempre el
      // alto plegado, porque el contenido solo se desplaza con la cabecera plegada: con el
      // alto abierto empujaría los títulos mientras se pliega. Solo se cambia en reposo,
      // porque obliga a recalcular los estilos de todo el contenedor.
      if (avance !== destino) return;
      const plegable = marco.offsetHeight - RELLENO_PLEGADA.arriba - RELLENO_PLEGADA.abajo - altoCompactoMedido;
      const tope = `${cabecera.offsetHeight - (avance === RECORRIDO ? 0 : plegable)}px`;
      if (scroller.style.getPropertyValue("--tope-secciones") !== tope) {
        scroller.style.setProperty("--tope-secciones", tope);
      }
    };
    const limpiarCanal = () => {
      if (!scroller) return;
      scroller.classList.remove("canal-cabecera");
      scroller.style.removeProperty("--alto-cabecera");
      scroller.style.removeProperty("--tope-secciones");
    };

    const pintar = () => {
      const progresoDetalle = suavizar(acotar(avance / FIN_DETALLE));
      const datos = 1 - progresoDetalle;
      const progresoTitulo = suavizar(acotar((avance - INICIO_TITULO) / (FIN_TITULO - INICIO_TITULO)));
      const estaPlegada = progresoTitulo >= 0.85;

      // 1) Bloque de detalle: se desvanece, sube ligeramente y colapsa su altura.
      const altoDetalle = altoDetalleMedido * datos;
      detalleEl.style.height = datos === 1 ? "" : `${altoDetalle}px`;
      detalleEl.style.overflow = datos < 1 ? "hidden" : "";
      detalleEl.style.opacity = String(datos);
      detalleEl.style.pointerEvents = datos < 0.25 ? "none" : "";
      detalleContenido.style.transform =
        datos === 1 || movimientoReducido.matches ? "" : `translateY(${-8 * progresoDetalle}px)`;
      detalleEl.inert = datos === 0;

      // 2) Cross-fade entre título expandido (multilínea) y compacto (1 línea con elipsis).
      const opacidadExpandido = 1 - acotar(progresoTitulo * 1.35);
      const opacidadCompacto = acotar((progresoTitulo - 0.28) / 0.72);
      const altoZona = mezclar(Math.max(altoTituloMedido, altoCompactoMedido), altoCompactoMedido, progresoTitulo);

      tituloZona.style.height = progresoTitulo === 0 ? "" : `${altoZona}px`;
      tituloExpandido.style.opacity = String(opacidadExpandido);
      tituloExpandido.style.transform =
        progresoTitulo === 0 || movimientoReducido.matches ? "" : `translateY(${-6 * progresoTitulo}px)`;
      tituloExpandido.style.pointerEvents = opacidadExpandido < 0.2 ? "none" : "";
      tituloExpandido.inert = opacidadExpandido === 0;

      tituloCompactoEl.style.opacity = String(opacidadCompacto);
      tituloCompactoEl.style.transform =
        progresoTitulo === 1 || movimientoReducido.matches ? "" : `translateY(${6 * (1 - opacidadCompacto)}px)`;
      tituloCompactoEl.style.pointerEvents = opacidadCompacto < 0.3 ? "none" : "";
      tituloCompactoEl.tabIndex = estaPlegada ? 0 : -1;

      // 3) Espaciado vertical y elevación al plegarse.
      marco.style.paddingTop = `${mezclar(RELLENO_ABIERTA.arriba, RELLENO_PLEGADA.arriba, progresoTitulo)}px`;
      marco.style.paddingBottom = `${mezclar(RELLENO_ABIERTA.abajo, RELLENO_PLEGADA.abajo, progresoTitulo)}px`;
      cabecera.dataset.plegada = String(estaPlegada);
      cabecera.style.setProperty("--progreso-pliegue", String(progresoTitulo));

      if (estaPlegada !== ultimaPlegada) {
        ultimaPlegada = estaPlegada;
        setPlegada(estaPlegada);
      }
      pintarCanal();
    };

    const actualizar = (tiempo = performance.now()) => {
      cuadro = 0;
      const dt = ultimoTiempo ? Math.min(0.06, (tiempo - ultimoTiempo) / 1000) : 1 / 60;
      ultimoTiempo = tiempo;
      const factor = movimientoReducido.matches ? 1 : 1 - Math.pow(0.8, dt * 60);
      avance += (destino - avance) * factor;
      if (Math.abs(destino - avance) < 0.35) avance = destino;
      pintar();
      if (avance !== destino) cuadro = requestAnimationFrame(actualizar);
      else ultimoTiempo = 0;
    };

    const programar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(actualizar);
    };

    // Si el usuario deja la cabecera en un punto intermedio al soltar el gesto,
    // la asienta suavemente hacia el extremo más cercano para no dejar texto ambiguo.
    const programarAsentamiento = () => {
      window.clearTimeout(temporizadorAsentar);
      if (destino === 0 || destino === RECORRIDO) return;
      temporizadorAsentar = window.setTimeout(() => {
        if (!scroller || scroller.scrollTop > 0) {
          destino = RECORRIDO;
        } else {
          destino = destino >= RECORRIDO * 0.42 ? RECORRIDO : 0;
        }
        programar();
      }, ESPERA_ASENTAR_MS);
    };

    const detenerVigiliaSubida = () => {
      abriendoHaciaArriba = false;
      if (cuadroSubir) {
        cancelAnimationFrame(cuadroSubir);
        cuadroSubir = 0;
      }
    };

    const abrirDesdeArriba = () => {
      detenerVigiliaSubida();
      window.clearTimeout(temporizadorAsentar);
      if (scroller && scroller.scrollTop !== 0) scroller.scrollTop = 0;
      destino = 0;
      programar();
    };

    const vigilarSubida = () => {
      let ultimoTop = scroller?.scrollTop ?? 0;
      let cuadrosQuieto = 0;
      const revisar = () => {
        cuadroSubir = 0;
        if (!abriendoHaciaArriba || !scroller) return;
        const topActual = scroller.scrollTop;
        if (topActual <= 1) {
          abrirDesdeArriba();
          return;
        }
        cuadrosQuieto = Math.abs(topActual - ultimoTop) < 0.5 ? cuadrosQuieto + 1 : 0;
        ultimoTop = topActual;
        // Safari no siempre emite `scroll` en 0 ni `scrollend` al terminar un smooth scroll.
        if (cuadrosQuieto >= 20) {
          detenerVigiliaSubida();
          return;
        }
        cuadroSubir = requestAnimationFrame(revisar);
      };
      if (cuadroSubir) cancelAnimationFrame(cuadroSubir);
      cuadroSubir = requestAnimationFrame(revisar);
    };

    alternarRef.current = () => {
      window.clearTimeout(temporizadorAsentar);
      scroller ??= contenedorConScroll(cabecera);
      const abrir = destino > RECORRIDO * 0.5;
      if (abrir && scroller && scroller.scrollTop > 1) {
        abriendoHaciaArriba = true;
        destino = RECORRIDO;
        scroller.scrollTo({ top: 0, behavior: movimientoReducido.matches ? "auto" : "smooth" });
        if (scroller.scrollTop <= 1) {
          abrirDesdeArriba();
        } else {
          vigilarSubida();
        }
        return;
      }
      detenerVigiliaSubida();
      destino = abrir ? 0 : RECORRIDO;
      programar();
    };

    plegarRef.current = (plegar) => {
      window.clearTimeout(temporizadorAsentar);
      detenerVigiliaSubida();
      destino = plegar ? RECORRIDO : 0;
      programar();
    };

    const consumir = (delta: number, evento: Event) => {
      scroller ??= contenedorConScroll(cabecera);
      if (!scroller || !delta || !evento.cancelable || document.body.hasAttribute("data-scroll-locked")) return;
      detenerVigiliaSubida();
      const objetivo = evento.target instanceof Element ? evento.target : null;
      if (!objetivo || !scroller.contains(objetivo) || scroller.scrollTop > 0) return;
      if (objetivo.closest('[role="dialog"], [role="listbox"], [role="menu"], textarea, select')) return;
      for (let elemento: Element | null = objetivo; elemento && elemento !== scroller; elemento = elemento.parentElement) {
        const overflow = getComputedStyle(elemento).overflowY;
        if (
          (overflow === "auto" || overflow === "scroll") &&
          elemento.scrollHeight > elemento.clientHeight + 1 &&
          (delta > 0 ? elemento.scrollTop + elemento.clientHeight < elemento.scrollHeight - 1 : elemento.scrollTop > 0)
        ) {
          return;
        }
      }
      if ((delta > 0 && destino < RECORRIDO) || (delta < 0 && destino > 0)) {
        evento.preventDefault();
        destino = Math.min(RECORRIDO, Math.max(0, destino + delta));
        programar();
        programarAsentamiento();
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
    const alDesplazar = (evento: Event) => {
      if (!scroller || evento.target !== scroller) return;
      if (abriendoHaciaArriba) {
        if (scroller.scrollTop <= 1) abrirDesdeArriba();
        return;
      }
      // Ignora <= 1 (rebote elástico negativo en Safari y residuos subpíxel en pantallas Retina).
      if (scroller.scrollTop <= 1 || destino === RECORRIDO) return;
      window.clearTimeout(temporizadorAsentar);
      destino = RECORRIDO;
      programar();
    };
    const alFinDesplazar = (evento: Event) => {
      if (!abriendoHaciaArriba || !scroller || evento.target !== scroller) return;
      if (scroller.scrollTop <= 2) {
        abrirDesdeArriba();
      } else {
        detenerVigiliaSubida();
      }
    };

    // Remide cuando cambia el ancho o el contenido del detalle (p. ej. "Ver más").
    const observador = new ResizeObserver(() => {
      const nuevoScroller = contenedorConScroll(cabecera);
      if (nuevoScroller !== scroller) {
        limpiarCanal();
        scroller = nuevoScroller;
      }
      medir();
      pintar();
    });
    observador.observe(marco);
    observador.observe(detalleContenido);
    observador.observe(tituloExpandido);

    medir();
    pintar();
    window.addEventListener("wheel", alRueda, { passive: false });
    window.addEventListener("touchstart", alInicioToque, { passive: true });
    window.addEventListener("touchmove", alMoverToque, { passive: false });
    window.addEventListener("keydown", alTeclado);
    document.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    document.addEventListener("scrollend", alFinDesplazar, { capture: true, passive: true });
    return () => {
      window.removeEventListener("wheel", alRueda);
      window.removeEventListener("touchstart", alInicioToque);
      window.removeEventListener("touchmove", alMoverToque);
      window.removeEventListener("keydown", alTeclado);
      document.removeEventListener("scroll", alDesplazar, { capture: true });
      document.removeEventListener("scrollend", alFinDesplazar, { capture: true });
      window.clearTimeout(temporizadorAsentar);
      detenerVigiliaSubida();
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      limpiarCanal();
      alternarRef.current = null;
      plegarRef.current = null;
    };
  }, []);

  // Después del efecto que arma el pliegue: también vale al abrir una carpeta por su enlace.
  useEffect(() => {
    plegarRef.current?.(enCarpeta);
  }, [enCarpeta]);

  return (
    <header
      ref={cabeceraRef}
      data-plegada="false"
      className="group/cabecera sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm transition-shadow duration-200 data-[plegada=true]:shadow-[0_1px_12px_rgb(15_23_42/0.06)] dark:border-white/10 dark:bg-[#101622]/95 dark:data-[plegada=true]:shadow-[0_1px_14px_rgb(0_0_0/0.35)]"
    >
      <div ref={marcoRef} className="mx-auto w-full max-w-5xl px-6 pt-5 pb-4">
        <div ref={filaRef} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {/* Con el escritorio angosto los botones bajan de línea: si no, le quitan todo el ancho al título. */}
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-x-3 sm:gap-x-3.5">
            {icono && <span className="flex h-7 w-7 shrink-0 items-center justify-center">{icono}</span>}
            <div className="min-w-0 flex-1">
              <div ref={tituloZonaRef} className="relative overflow-hidden">
                <div ref={tituloExpandidoRef} className="will-change-[opacity,transform]">
                  {titulo}
                </div>
                <button
                  ref={tituloCompactoRef}
                  type="button"
                  title={tituloCompacto}
                  aria-label="Expandir ficha del proyecto"
                  tabIndex={-1}
                  onClick={() => alternarRef.current?.()}
                  className="pointer-events-none absolute inset-x-0 top-0 flex h-7 w-full cursor-pointer items-center gap-x-1.5 text-left opacity-0 will-change-[opacity,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50 rounded-sm"
                >
                  <span className="min-w-0 truncate text-[16px] leading-6 font-semibold tracking-[-0.01em] text-slate-900 dark:text-white">
                    {tituloCompacto}
                  </span>
                </button>
              </div>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-x-2">
            {acciones}
            <button
              type="button"
              onClick={() => alternarRef.current?.()}
              aria-label={plegada ? "Expandir ficha del proyecto" : "Contraer ficha del proyecto"}
              title={plegada ? "Expandir ficha" : "Contraer ficha"}
              aria-expanded={!plegada}
              className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50 dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-slate-200"
            >
              <ChevronDown size={15} className={plegada ? "transition-transform duration-200" : "rotate-180 transition-transform duration-200"} />
            </button>
          </div>
        </div>
        <div ref={detalleRef}>
          <div ref={detalleContenidoRef} className="will-change-[opacity,transform]">
            {detalle}
          </div>
        </div>
      </div>
      {pie && <div className="mx-auto w-full max-w-5xl px-6">{pie}</div>}
    </header>
  );
}
