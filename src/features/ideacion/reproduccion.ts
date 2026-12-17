import type { MensajeIdea, PerfilIdea } from "@/db/schema";
import {
  avanzar as avanzarMotor,
  sincronizar as sincronizarMotor,
  TIEMPOS,
  vistaDe,
  type EstadoCampo,
  type Fase,
  type FuenteEdicion as FuenteGenerica,
  type Maquina as MaquinaGenerica,
  type ObjetivoEdicion as ObjetivoGenerico,
  type VistaEdicion as VistaGenerica,
} from "@/lib/reproduccion-edicion";
import { esCampoEditable, leerCampo, type CampoEditable } from "./domain/edicion";

/**
 * Cómo se ve en la ficha una edición de Hugo: su orbe viaja hasta el campo,
 * marca el texto anterior como seleccionado y escribe el nuevo a su ritmo,
 * sin importar si el modelo lo mandó de golpe o letra por letra. Es una
 * máquina pura: el componente la avanza en cada cuadro y la dibuja.
 */

export type ObjetivoEdicion = ObjetivoGenerico<CampoEditable>;
export type FuenteEdicion = FuenteGenerica<CampoEditable>;
export type Maquina = MaquinaGenerica<CampoEditable>;
export type VistaEdicion = VistaGenerica<CampoEditable>;
export type { EstadoCampo, Fase };
export { TIEMPOS, vistaDe };

export function sincronizar(
  maquina: Maquina | null,
  fuente: FuenteEdicion,
  perfilAntes: PerfilIdea,
  ahora: number,
  instantaneo = false,
): Maquina | null {
  return sincronizarMotor(maquina, fuente, (campo, indice) => leerCampo(perfilAntes, campo, indice) ?? "", ahora, instantaneo);
}

export function avanzar(m: Maquina, ahora: number): Maquina | null {
  return avanzarMotor(m, ahora, TIEMPOS);
}

/** Ids de los mensajes del equipo que Hugo contestó con una edición. */
export function clavesEditadas(mensajes: MensajeIdea[]): string[] {
  return mensajes.flatMap((m) => (m.de === "hugo" && m.edicion?.length && m.respondeA ? [m.respondeA] : []));
}

/**
 * La edición que hay que mostrar ahora: lo que Hugo va escribiendo en vivo
 * para el mensaje que contesta, o su respuesta guardada más reciente si es
 * nueva (no estaba al abrir la página). Una respuesta guardada sin cambios
 * llega con objetivos vacíos para soltar la edición que se estaba mostrando.
 * `mensajes` son los de la idea en todos los hilos, en orden.
 */
export function fuenteDeEdicion({
  mensajes,
  vistas,
  pendiente,
  enVivo,
}: {
  mensajes: MensajeIdea[];
  /** Ediciones que ya estaban al abrir la página: no se repiten. */
  vistas: ReadonlySet<string>;
  /** Mensaje del equipo que Hugo está contestando. */
  pendiente: string | null;
  enVivo: { cambios: { campo: string; indice: number | null; texto: string }[]; listo: boolean };
}): FuenteEdicion | null {
  const ultima = mensajes.findLast((m) => m.de === "hugo" && m.respondeA);
  const guardada = ultima?.respondeA && !vistas.has(ultima.respondeA) ? { respuesta: ultima, clave: ultima.respondeA } : null;
  // Lo que se escribe en vivo manda mientras su respuesta no se haya guardado.
  const enCurso = pendiente !== null && pendiente !== guardada?.clave && enVivo.cambios.length > 0;
  if (guardada && !enCurso) {
    // Una edición deshecha ya no está en la ficha: no se anima. Solo se animan
    // las reescrituras de texto, y no las de una lista a la que se le agregó o
    // quitó algo en la misma edición: sus posiciones ya no son las de ahora.
    const edicion = guardada.respuesta.deshecha ? [] : (guardada.respuesta.edicion ?? []);
    const movidas = new Set(edicion.flatMap((c) => (c.operacion ? [c.campo] : [])));
    const objetivos = edicion.flatMap((c): ObjetivoEdicion[] =>
      !c.operacion && !movidas.has(c.campo) && esCampoEditable(c.campo)
        ? [{ campo: c.campo, indice: c.indice, texto: c.despues, antes: c.antes }]
        : [],
    );
    return { clave: guardada.clave, objetivos, final: true, confirmada: true };
  }
  if (!pendiente || enVivo.cambios.length === 0) return null;
  const objetivos = enVivo.cambios.flatMap((c): ObjetivoEdicion[] =>
    esCampoEditable(c.campo) ? [{ campo: c.campo, indice: c.indice, texto: c.texto, antes: null }] : [],
  );
  return { clave: pendiente, objetivos, final: enVivo.listo, confirmada: false };
}
