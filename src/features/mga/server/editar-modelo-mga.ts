import "server-only";
import { randomUUID } from "node:crypto";
import type { CitaRespaldo, ModeloMga } from "@/db/schema/modelos-mga";
import { buscarFragmentosConNumero } from "../data/buscar-fragmentos-con-numero";
import { guardarModeloMga } from "../data/guardar-modelo-mga";
import { obtenerEstadoProyectoModelo } from "../data/obtener-estado-proyecto-modelo";
import { obtenerFragmentoExpediente } from "../data/obtener-fragmento-expediente";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { modeloEditableEn } from "../domain/edicion";
import { datoEn, nombreDato, type OperacionModelo, type RutaDato, type ValorMagnitud } from "../domain/operaciones";
import { coincidencias, extractoConNumero, formasDeNumero, fragmentoTraeNumero, numeroDe, palabrasClave, respaldoAlEditar } from "../domain/respaldo";
import { operarModelo } from "../operar";

type Fallo = { error: string };

/**
 * Cambia el modelo desde el panel. Lee el modelo vigente, arma las
 * operaciones sobre él, las aplica y lo guarda con quien lo cambió. Si alguien
 * guardó en el medio (Hugo o el panel de otra persona), lo intenta otra vez
 * sobre lo nuevo: las operaciones van por id, no por posición.
 */
export async function editarModeloMga(
  proyectoId: string,
  autor: string,
  construir: (modelo: ModeloMga) => OperacionModelo[] | Fallo,
  versionEsperada?: number,
): Promise<Fallo | null> {
  const estado = await obtenerEstadoProyectoModelo(proyectoId);
  if (!estado) return { error: "El proyecto no existe." };
  if (!modeloEditableEn(estado)) return { error: "El modelo solo se edita mientras el proyecto está en Estructuración o en Formulación." };

  for (let intento = 0; intento < 3; intento++) {
    const fila = await obtenerModeloMga(proyectoId);
    if (!fila) return { error: "El proyecto todavía no tiene modelo MGA. Ármalo primero." };
    if (versionEsperada !== undefined && fila.version !== versionEsperada) return { error: "El modelo cambió. Revisa la cifra antes de confirmar." };
    const operaciones = construir(fila.modelo);
    if ("error" in operaciones) return operaciones;
    const resultado = operarModelo(fila.modelo, operaciones, { autor, ahora: new Date(), nuevoId: randomUUID });
    if ("error" in resultado) return resultado;
    const guardado = await guardarModeloMga({ proyectoId, modelo: resultado.modelo, fuentes: fila.fuentes, version: fila.version, actualizadoPor: autor });
    if (guardado.guardado) return null;
  }
  return { error: "El modelo cambió varias veces mientras guardabas. Intenta de nuevo." };
}

/** Fija una cifra como la escribió una persona: queda confirmada por ella. Con el mismo valor, la confirma. */
export function fijarCifra(proyectoId: string, autor: string, ruta: RutaDato, valor: number | ValorMagnitud | null) {
  return editarModeloMga(proyectoId, autor, (modelo) => {
    const dato = datoEn(modelo, ruta);
    if (!dato) return { error: "Esa cifra ya no está en el modelo." };
    return [{ op: "fijarDato", ruta, valor, respaldo: respaldoAlEditar(dato, valor, autor) }];
  });
}

/** Un fragmento del expediente que puede respaldar una cifra, para elegirlo con un clic. */
export type CandidatoRespaldo = { versionId: string; orden: number; documento: string; pagina: number | null; extracto: string };

/** Cuántos candidatos se muestran. */
const MAX_CANDIDATOS = 3;

/**
 * Busca en el expediente hasta tres fragmentos que traen la cifra como número
 * suelto, ordenados por cuántas palabras del dato traen ("población",
 * "estudiantes", el nombre del sitio). No llama al modelo.
 */
export async function candidatosRespaldo(proyectoId: string, ruta: RutaDato): Promise<{ candidatos: CandidatoRespaldo[] } | Fallo> {
  const fila = await obtenerModeloMga(proyectoId);
  if (!fila) return { error: "El proyecto todavía no tiene modelo MGA." };
  const dato = datoEn(fila.modelo, ruta);
  const numero = dato ? numeroDe(dato.valor) : null;
  if (!dato || numero === null) return { error: "Primero escribe la cifra." };

  const palabras = palabrasClave([nombreDato(fila.modelo, ruta), ...contextoDe(fila.modelo, ruta)]);
  const fragmentos = (await buscarFragmentosConNumero(proyectoId, formasDeNumero(numero))).filter((f) => fragmentoTraeNumero(f.texto, numero));
  const ordenados = fragmentos
    .map((f) => ({ f, puntos: coincidencias(f.texto, palabras) }))
    .sort((a, b) => b.puntos - a.puntos);
  const candidatos: CandidatoRespaldo[] = [];
  const porDocumento = new Map<string, number>();
  for (const { f } of ordenados) {
    // A lo sumo dos del mismo documento, para mostrar fuentes distintas.
    if ((porDocumento.get(f.documentoId) ?? 0) >= 2) continue;
    const extracto = extractoConNumero(f.texto, numero);
    if (!extracto) continue;
    porDocumento.set(f.documentoId, (porDocumento.get(f.documentoId) ?? 0) + 1);
    candidatos.push({ versionId: f.versionId, orden: f.orden, documento: f.documento, pagina: f.pagina, extracto });
    if (candidatos.length === MAX_CANDIDATOS) break;
  }
  return { candidatos };
}

/** Las palabras que acompañan una cifra en el modelo, para reconocer el fragmento que habla de ella. */
export function contextoDe(modelo: ModeloMga, ruta: RutaDato): (string | null | undefined)[] {
  const ident = modelo.identificacion;
  switch (ruta.dato) {
    case "magnitud":
      return [ident.problema.enunciado, ident.problema.magnitud.valor?.unidad];
    case "poblacion_afectada":
    case "poblacion_objetivo":
      return [ident.poblacion.descripcion, "población"];
    case "beneficiarios": {
      const sitio = modelo.sitios.find((s) => s.id === ruta.id);
      return [sitio?.nombre, sitio?.municipio, ident.poblacion.descripcion, "beneficiarios"];
    }
    case "meta": {
      const indicador = modelo.preparacion.productos.flatMap((p) => p.indicadores).find((i) => i.id === ruta.id);
      return [indicador?.nombre, indicador?.unidad];
    }
    case "costo_alternativa": {
      const alternativa = modelo.preparacion.alternativas.find((a) => a.id === ruta.id);
      return [alternativa?.nombre, "costo", "inversión"];
    }
    case "costo_operacion":
      return [modelo.preparacion.operacion?.responsable, "operación", "mantenimiento", "costo anual"];
    case "oferta":
    case "demanda": {
      const necesidad = modelo.preparacion.necesidades.find((n) => n.id === ruta.id);
      return [necesidad?.bien, necesidad?.unidad, ruta.dato, String(ruta.anio)];
    }
    case "beneficio_cantidad":
    case "beneficio_valor": {
      const beneficio = modelo.preparacion.beneficios.find((b) => b.id === ruta.id);
      return [beneficio?.descripcion, beneficio?.unidad, String(ruta.anio)];
    }
    case "fuente": {
      const fuente = modelo.programacion.fuentes.find((f) => f.id === ruta.id);
      return [fuente?.entidad, "aporte", "vigencia", fuente ? String(fuente.vigencia) : null];
    }
    case "focalizacion": {
      const f = modelo.programacion.focalizacion.find((x) => x.id === ruta.id);
      return [f?.categoria, "beneficiarios"];
    }
    case "caracteristica": {
      const c = ident.poblacion.caracteristicas.find((x) => x.id === ruta.id);
      return [c?.categoria, "población"];
    }
    case "meta_seguimiento": {
      const i = [...(ident.indicadoresObjetivo ?? []), ...(modelo.programacion.indicadoresGestion ?? [])].find((x) => x.id === ruta.id);
      return [i?.nombre, i?.unidad, "meta"];
    }
  }
}

/**
 * Deja una cifra con fuente con el fragmento que eligió una persona. El código
 * vuelve a comprobar que el fragmento es del expediente vigente y que trae el
 * número, y guarda como cita el tramo alrededor del número.
 */
export function respaldarCifra(proyectoId: string, autor: string, ruta: RutaDato, versionId: string, orden: number) {
  return obtenerFragmentoExpediente(proyectoId, versionId, orden).then((fragmento) =>
    editarModeloMga(proyectoId, autor, (modelo) => {
      if (!fragmento) return { error: "Ese fragmento ya no está en el expediente vigente." };
      const dato = datoEn(modelo, ruta);
      const numero = dato ? numeroDe(dato.valor) : null;
      if (!dato || numero === null) return { error: "La cifra ya no tiene valor." };
      const extracto = extractoConNumero(fragmento.texto, numero);
      if (!extracto) return { error: `El fragmento no trae el número ${numero.toLocaleString("es-CO")}: la cifra cambió.` };
      const cita: CitaRespaldo = { documentoId: fragmento.documentoId, versionId: fragmento.versionId, documento: fragmento.documento, pagina: fragmento.pagina, fragmento: extracto };
      return [{ op: "fijarDato", ruta, valor: dato.valor, respaldo: { tipo: "con_fuente", cita } }];
    }),
  );
}
