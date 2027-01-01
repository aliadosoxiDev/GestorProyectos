import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { expedienteConMetadatos } from "@/db/expediente";
import type { ActivoAlcance, CambioAlcance } from "@/db/schema";
import { municipiosDe } from "@/features/catalogos/divipola";
import { lectorDeLibros, verHojasExcel } from "@/features/expediente/server/lector-libros";
import { claveEncabezado } from "@/lib/libros";
import { listarCambiosAlcance } from "../data/listar-cambios-alcance";
import { obtenerAlcance, type AlcanceProyecto } from "../data/obtener-alcance";
import { obtenerAtrasados } from "../data/obtener-atrasados";
import { proponerCambioAlcance } from "../data/proponer-cambio-alcance";
import { aplicarDiferencia, compararAlcances, municipioOficial, municipiosSinSedes, porMunicipio, resumenDiferencia, sinCambios, totalesPorComponente } from "../domain/alcance";
import { alcanceDesdeLibro } from "../domain/desde-libro";
import { editarAlcance } from "../domain/editar";
import { alcanceCerrado, MOTIVO_CERRADO } from "../domain/estados";
import { alcanceDesdeLibroSchema, cambioAlcanceSchema } from "../schemas";
import { resumenAlcance } from "./texto-alcance";

const DESAPARECIO = { error: "El proyecto ya no existe." };
const MAX_NOMBRES = 15;

type Autor = { origen: CambioAlcance["origen"]; usuarioId: string | null };
type Comunes = { motivo: string; fuente: string; municipiosDeLaFicha: string[] | null };

const municipiosOficiales = ({ proyecto }: AlcanceProyecto) =>
  [...new Set([proyecto.departamento, ...proyecto.otrosTerritorios.map((t) => t.departamento)])].flatMap((d) => municipiosDe(d));

/** Los municipios con que queda la ficha, null si no cambian. */
function municipiosNuevos(alcance: AlcanceProyecto, pedidos: string[] | null, salen: string[] = []) {
  const antes = alcance.proyecto.municipios;
  const fuera = new Set(salen.map(claveEncabezado));
  const lista = pedidos ?? antes.filter((m) => !fuera.has(claveEncabezado(m)));
  const oficial = municipioOficial(municipiosDe(alcance.proyecto.departamento));
  const nombres = lista.map((m) => ({ m, oficial: oficial(m) }));
  const raros = pedidos ? nombres.filter((n) => !n.oficial).map((n) => n.m) : [];
  if (raros.length > 0) return { error: `No son municipios de ${alcance.proyecto.departamento ?? "un departamento definido en la ficha"}: ${raros.join(", ")}.` };
  const despues = [...new Set(nombres.map((n) => n.oficial ?? n.m))];
  if (despues.length === antes.length && despues.every((m) => antes.includes(m))) return { municipios: null };
  if (despues.length === 0) return { error: "La ficha no puede quedar sin municipios." };
  if (!alcance.fichaEditable) return { error: "El proyecto ya se evaluó y los municipios de la ficha no se corrigen desde aquí. Propón solo el cambio de sedes." };
  return { municipios: { antes, despues } };
}

/**
 * Leer el alcance y proponer cambios. Las propuestas no cambian nada: el código
 * calcula la diferencia y una persona la confirma en la carpeta Alcance. Las
 * usan Hugo en los chats del proyecto y Claude por el conector.
 */
export function herramientasAlcance(proyectoId: string, autor: Autor, { leerLibro: lectorExterno }: { leerLibro?: ReturnType<typeof lectorDeLibros> } = {}) {
  async function proponer(alcance: AlcanceProyecto, nuevo: ActivoAlcance[], comunes: Comunes, avisos: string[], salen?: string[]) {
    const ficha = municipiosNuevos(alcance, comunes.municipiosDeLaFicha, salen);
    if ("error" in ficha) return ficha;
    const diferencia = { ...compararAlcances(alcance.activos, nuevo), municipios: ficha.municipios };
    if (sinCambios(diferencia)) return { sinCambios: true, avisos, aviso: "El alcance ya está así: no se propuso nada." };

    const queda = aplicarDiferencia(alcance.activos, diferencia);
    const municipios = ficha.municipios?.despues ?? alcance.proyecto.municipios;
    const vacios = municipiosSinSedes(municipios, queda);

    const { yaEstaba } = await proponerCambioAlcance({
      proyectoId, origen: autor.origen, propuestoPor: autor.usuarioId, motivo: comunes.motivo, fuente: comunes.fuente, diferencia, avisos, revisionBase: alcance.revision,
    });
    const otros = (await listarCambiosAlcance(proyectoId)).filter((c) => c.estado === "pendiente").length - 1;
    return {
      propuesto: true,
      ...(yaEstaba && { aviso: "Este mismo cambio ya estaba propuesto. No se repitió." }),
      cambio: resumenDiferencia(diferencia),
      ...(diferencia.salen.length > 0 && { salen: diferencia.salen.slice(0, MAX_NOMBRES).map((a) => `${a.nombre} (${a.municipio})`) }),
      quedaria: {
        municipiosDeLaFicha: municipios.length,
        ...(vacios.length > 0 && { municipiosDeLaFichaSinSedes: vacios }),
        municipiosConSedes: porMunicipio(queda).length,
        sedesOActivos: queda.length,
        componentes: totalesPorComponente(queda),
      },
      ...(otros > 0 && { otrosPorConfirmar: `Hay ${otros} más por confirmar en la carpeta. Lo que quedaría no los cuenta.` }),
      avisos,
      sigue: "Nada cambia hasta que una persona lo confirme en la carpeta Alcance del proyecto, en la app. Cuéntale qué cambia, compara cómo quedaría con lo que esperaba y dile los avisos.",
    };
  }

  /** El alcance sobre el que se propone, o por qué no se puede. */
  async function editable() {
    const alcance = await obtenerAlcance(proyectoId);
    if (!alcance) return DESAPARECIO;
    return alcanceCerrado(alcance.proyecto.estado) ? { error: MOTIVO_CERRADO } : alcance;
  }

  const leerLibro = lectorExterno ?? (async (documento: string) => lectorDeLibros(await expedienteConMetadatos(proyectoId))(documento));

  return {
    verHojasExcel: verHojasExcel(leerLibro),
    leerAlcance: tool({
      description:
        "El alcance vigente del proyecto, el que confirmó el equipo: municipios, sedes o activos con su código, qué recibe cada una, su concepto y su soporte, los totales que calcula el código, las decisiones con quién y cuándo, y los cambios por confirmar. " +
        "Manda sobre los documentos para decir qué cubre el proyecto. Con `municipio` lista solo sus sedes.",
      inputSchema: z.object({ municipio: z.string().trim().min(2).max(80).optional() }),
      execute: async ({ municipio }) => {
        const [alcance, cambios, atrasados] = await Promise.all([obtenerAlcance(proyectoId), listarCambiosAlcance(proyectoId), obtenerAtrasados(proyectoId)]);
        if (!alcance) return DESAPARECIO;
        const activos = municipio ? alcance.activos.filter((a) => claveEncabezado(a.municipio) === claveEncabezado(municipio)) : alcance.activos;
        return {
          ...(alcance.activos.length === 0 && { nota: "El equipo todavía no ha definido las sedes del alcance. Se puede proponer con proponerAlcanceDesdeLibro." }),
          ...resumenAlcance(alcance, cambios, atrasados),
          ...(municipio && activos.length === 0 && { aviso: `El alcance no tiene sedes en ${municipio}.` }),
          sedes: activos,
        };
      },
    }),
    proponerAlcanceDesdeLibro: tool({
      description:
        "Propone el alcance, o lo actualiza, con un libro de Excel del expediente: tú dices qué columna es cada dato y el código lee todas las filas, las compara por código y calcula qué entra, qué sale y qué cambia. " +
        "Úsala si el equipo pide definir el alcance o llegó un listado nuevo de sedes. Mira antes los encabezados exactos con verHojasExcel. Si las sedes vienen repartidas en varios libros, haz una propuesta por libro con modo agregar.",
      inputSchema: alcanceDesdeLibroSchema,
      execute: async ({ documento, motivo, fuente, municipiosDeLaFicha, ...lectura }) => {
        const alcance = await editable();
        if ("error" in alcance) return alcance;
        const libro = await leerLibro(documento);
        if ("error" in libro) return libro;
        const leido = alcanceDesdeLibro(libro.hojas, lectura, alcance.activos, municipioOficial(municipiosOficiales(alcance)));
        if ("error" in leido) return leido;
        return proponer(alcance, leido.activos, { motivo, fuente, municipiosDeLaFicha }, leido.avisos);
      },
    }),
    proponerCambioAlcance: tool({
      description:
        "Propone un cambio puntual del alcance que decidió el equipo: sacar un municipio o unas sedes, quitarles un componente, corregir cantidades o corregir los municipios de la ficha. " +
        "Sirve aunque todavía no haya sedes cargadas: en ese caso solo cambia los municipios de la ficha.",
      inputSchema: cambioAlcanceSchema,
      execute: async ({ motivo, fuente, municipiosDeLaFicha, ...edicion }) => {
        const alcance = await editable();
        if ("error" in alcance) return alcance;
        const nuevo = editarAlcance(alcance.activos, edicion, alcance.proyecto.municipios);
        if ("error" in nuevo) return nuevo;
        return proponer(alcance, nuevo, { motivo, fuente, municipiosDeLaFicha }, [], edicion.sacarMunicipios);
      },
    }),
  };
}
