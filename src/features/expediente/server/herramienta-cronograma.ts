import "server-only";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { CodigoGuardado } from "@/features/conversaciones/server/generar-documento";
import { ejecutarPython, SandboxNoDisponibleError } from "@/lib/codigo/ejecutor";
import { hojasConColor } from "@/lib/documentos/hojas-con-color";
import { cronogramasDe, describirCronograma, hayCronogramaQueCorrer, planearCambio } from "../domain/cambio-de-cronograma";
import { fechasSinRespaldo, llenarFechas } from "../domain/fechas-en-textos";
import { diaIso, fechaLarga } from "../domain/lectura-de-cronograma";
import { diasDichos, laDijoElEquipo } from "../domain/fechas-dichas";
import { HOJA_DE_CALCULO } from "./lector-libros";
import { scriptDeCronograma } from "./script-cronograma";
import { conPorRevisar, type Taller } from "./taller-codigo";

/** Va antes que las reglas de ejecutarCodigo: para un cronograma que ya existe, esto es lo primero. */
export const REGLA_CRONOGRAMA =
  "Cambiar las fechas de un cronograma de Excel que ya existe: léelo con leerCronograma, que da cada actividad con su fila, sus textos y sus fechas, y cámbialo con cambiarCronograma. No lo leas ni lo pintes con ejecutarCodigo, ni calcules a mano la fecha de cada actividad. " +
  "En cambiarCronograma van solo las fechas que dio el equipo y qué actividad arrastra a las demás, a todas o solo a las que siguen: el código corre el resto, conserva las duraciones, cuenta los días hábiles, pinta las barras y mueve los meses del encabezado. No calcules antes cómo va a quedar: la respuesta trae la fecha de cada actividad, y si una queda mal la mueves con ajustes. Lee otrosTextos antes de llamarla, y pon en textos los títulos, notas y nombres que queden falsos o que pidieron cambiar. " +
  "Hazlo todo en una sola llamada y contesta: el archivo sale revisado y no hay que volver a abrirlo. Para corregir uno que ya entregaste, lee su script con leerDocumentoGenerado, que trae la llamada completa, y repítela con el cambio. " +
  "ejecutarCodigo queda para lo que esta herramienta diga que no puede. ";

/**
 * Va con lo que lee Hugo. Con el cronograma delante dudaba de cómo se corren
 * las demás, las calculaba a mano y terminaba pintándolas con código.
 */
const COMO_SE_CORRE =
  "Si pidieron mover fechas, lo que sigue es llamar a cambiarCronograma, sin calcular nada antes. Las demás actividades, o solo las que siguen si pidieron correr lo que depende de una, se corren los mismos meses y días que la que va en correrDemasCon, así que cada una conserva su duración y su distancia con ella: si esa pasa del 3 de febrero al 20 de marzo, todas se corren 1 mes y 17 días. No las redondees a meses completos, aunque un archivo anterior de este chat haya quedado así. El calendario arranca solo en el mes que toca, sin primerMes, y un hecho anterior queda sin barra. En actividades van solo las fechas del equipo. En textos, la fecha de una actividad va como {inicio 1.2} o {fin 1.2} y el código pone la que quedó. Si al ver el resultado una quedó mal, repite la llamada con ese ajuste.";

const actividad = z.string().trim().min(1).max(200).describe("Su número en el cronograma, como 2.3, o su nombre exacto.");

/**
 * Leer un cronograma y correrle las barras sin que Hugo escriba código ni
 * calcule fechas. `dicho` es lo que ha escrito el equipo en el chat.
 */
export function herramientasCronograma({ original, buscar, cronogramas, entregarRevisado }: Taller, dicho: string) {
  const dichos = diasDichos(dicho);
  /** Con cuáles actividades ya se avisó que otra pide una corrida distinta: si insiste, vale. */
  const avisadas = new Set<string>();
  /** Si ya se le devolvieron las fechas sin respaldo: si insiste, el archivo sale y el equipo las ve en la lista. */
  let dudasDevueltas = false;
  /** Lo mismo con el mes en que empieza el calendario, si corta barras. */
  let corteDevuelto = false;
  const abrir = async (nombre: string) => {
    const encontrado = buscar(nombre);
    if ("error" in encontrado) return encontrado;
    const { doc } = encontrado;
    if (!/\.xls[xm]$/i.test(doc.nombre)) {
      return { error: HOJA_DE_CALCULO.test(doc.nombre) ? `${doc.nombre} no es un .xlsx. Cámbialo con ejecutarCodigo.` : `${doc.nombre} no es un libro de Excel.` };
    }
    const bytes = await original(doc.storagePath);
    return { doc, bytes, hojas: hojasConColor(bytes) };
  };

  const leerCronograma = tool({
    description:
      "Lee un cronograma de Excel del expediente dibujado con casillas de color o marcadas con X: cada actividad con su fila, sus textos y las fechas que cubre su barra, y los títulos y notas de la hoja con su celda. Úsala antes de cambiarlo o de contestar cuándo va una actividad.",
    inputSchema: z.object({
      documento: z.string().trim().min(2).max(250).describe("Nombre exacto del inventario."),
      hoja: z.string().trim().max(100).optional().describe("Si el libro trae varios cronogramas. Sin ella se lee el primero."),
    }),
    execute: async ({ documento, hoja }) => {
      const libro = await abrir(documento);
      if ("error" in libro) return libro;
      const todos = cronogramasDe(libro.hojas);
      const elegido = hoja ? todos.find((c) => c.hoja.nombre.trim() === hoja) : todos[0];
      if (!elegido) {
        return {
          error: todos.length ? `La hoja «${hoja}» no tiene un cronograma con barras.` : "No encontré un cronograma con los meses y su año en el encabezado y barras pintadas o marcadas con X en las celdas. Léelo con ejecutarCodigo.",
          hojas: libro.hojas.map((h) => h.nombre),
        };
      }
      // El que se puede correr aquí ya no se corre con código. Uno que ya se intentó sigue como estaba.
      const seCorre = hayCronogramaQueCorrer([elegido.hoja]);
      if (seCorre && !cronogramas.has(libro.doc.id)) cronogramas.set(libro.doc.id, "leido");
      const otras = todos.filter((c) => c !== elegido).map((c) => c.hoja.nombre);
      return { documentos: [{ documento: libro.doc.nombre }], ...describirCronograma(elegido), hojasDelLibro: libro.hojas.map((h) => h.nombre), ...(otras.length && { otrosCronogramas: otras }), ...(seCorre && { siguiente: COMO_SE_CORRE }) };
    },
  });

  const cambiarCronograma = tool({
    description:
      "Corre las barras de un cronograma de Excel del expediente y entrega el archivo cambiado, con sus demás hojas, colores y formato. Tú das las fechas que dijo el equipo y qué arrastra a lo demás. El código calcula las otras fechas, pinta las casillas, cambia los meses del encabezado y agrega meses al final si hacen falta. Devuelve cómo quedó cada actividad.",
    inputSchema: z.object({
      // Los topes son holgados: rechazar la llamada por unas letras obliga a escribirla toda otra vez.
      proposito: z.string().trim().min(3).max(600).describe("Qué cambia, en una frase corta para el equipo."),
      documento: z.string().trim().min(2).max(250).describe("Nombre exacto del inventario."),
      hoja: z.string().trim().max(100).optional().describe("La hoja del cronograma, si hay varios."),
      actividades: z
        .array(z.object({ actividad, inicio: z.iso.date().optional(), fin: z.iso.date().optional() }))
        .min(1)
        .max(80)
        .describe("Solo las que tienen fecha dada por el equipo en el chat. Las demás, como las liquidaciones o la interventoría, no van: se corren solas y la respuesta trae sus fechas. Con solo el inicio se conserva la duración. Un hecho de un solo día lleva el mismo inicio y fin. Uno anterior al primer mes queda sin barra."),
      ajustes: z
        .array(z.object({ actividad, inicio: z.iso.date().optional(), fin: z.iso.date().optional(), motivo: z.string().trim().min(1).max(600).describe("Por qué, en una frase para el equipo.") }))
        .max(20)
        .optional()
        .describe("Las que mueves tú porque corridas quedarían mal, como unas pólizas antes de firmar el contrato. No las que dan lo mismo al correrse. El equipo debe saber que esa fecha la pusiste tú."),
      correrDemasCon: z
        .object({
          actividad: actividad.describe("Una de la lista anterior. Que conserve su duración, como la ejecución de un contrato y no su firma."),
          cuales: z.enum(["todas", "las que siguen"]).describe("«las que siguen» si pidieron correr lo que depende de ella o lo que va después: el código deja quietas las que iban antes. «todas» si pidieron correr todo el cronograma o se movió el arranque del proyecto."),
        })
        .optional()
        .describe("Qué actividad arrastra a las demás, que se corren lo mismo que ella. Sin esto, las demás no cambian de fecha."),
      dejarIgual: z.array(actividad).max(80).optional().describe("Las que no se corren con las demás."),
      primerMes: z.string().regex(/^20\d{2}-(?:0[1-9]|1[0-2])$/).optional().describe("AAAA-MM. Solo si el equipo pidió en qué mes empieza el calendario. Sin él, el código lo empieza donde ninguna barra queda cortada."),
      plazos: z
        .array(z.object({ actividad, diasHabiles: z.number().int().min(1).max(400), desde: z.iso.date() }))
        .max(20)
        .optional()
        .describe("Los plazos en días hábiles que digan las actividades, como «máximo 15 días hábiles desde la fiducia», con la fecha desde la que se cuentan: el día del hecho, no el siguiente. Devuelve cuándo vencen."),
      textos: z
        .array(z.object({ celda: z.string().regex(/^[A-Z]{1,3}[1-9]\d{0,4}$/), texto: z.string().max(3_000) }))
        .max(60)
        .optional()
        .describe("Los textos que cambian, con su celda y completos: lo que pidió el equipo y lo que queda falso con las fechas nuevas. Si nombras el inicio o el fin de una actividad, escribe {inicio 1.2} o {fin 1.2}: el código pone la fecha, con su año. No la calcules. Los meses del encabezado no van aquí."),
      acomodarTextos: z.boolean().optional().describe("true si pidieron que los textos se lean completos: ajusta el alto de las filas."),
      nombreArchivo: z.string().trim().min(3).max(200).describe("Nombre del archivo que se entrega, sin extensión. Si corriges uno de este mismo turno, el mismo nombre: lo reemplaza."),
    }),
    execute: async (pedido, { abortSignal }) => {
      const libro = await abrir(pedido.documento);
      if ("error" in libro) return libro;
      // Hugo pasa por fechas del equipo algunas que calculó él: se mira en lo que escribieron.
      const delEquipo = pedido.actividades.filter((a) => laDijoElEquipo(a, dichos));
      const sinDecir = pedido.actividades.filter((a) => !delEquipo.includes(a)).map((a) => ({ ...a, motivo: "Esta fecha no está en lo que escribió el equipo." }));
      const plan = planearCambio(libro.hojas, { ...pedido, actividades: delEquipo, ajustes: [...(pedido.ajustes ?? []), ...sinDecir], arrastreConfirmado: avisadas.has(pedido.correrDemasCon?.actividad ?? "") }, new Date());
      if ("error" in plan && pedido.correrDemasCon) avisadas.add(pedido.correrDemasCon.actividad);
      if ("error" in plan) {
        if (plan.conCodigo) cronogramas.set(libro.doc.id, "con codigo");
        return { error: plan.error };
      }

      const { textos, sinFecha } = llenarFechas(pedido.textos ?? [], plan.quedaron);
      if (sinFecha.length) return { error: `En textos hay fechas de actividades que no están en el cronograma o no tienen barra: ${sinFecha.join(", ")}.`, fechas: plan.fechas };
      const enLaHoja = libro.hojas.find((h) => h.nombre === plan.instrucciones.hoja)!.filas.flatMap((f) => f.map((c) => c.texto).filter(Boolean)).join(" | ");
      const escritas = fechasSinRespaldo(textos, plan.quedaron, dichos, [enLaHoja, ...plan.plazos].join(" | "));
      const deActividad = new Set(plan.quedaron.flatMap((q) => [q.inicio, q.fin]));
      const contados = (pedido.plazos ?? []).filter((p) => !dichos.has(p.desde.slice(5)) && !deActividad.has(diaIso(p.desde)!));
      const dudas = [
        ...(escritas.length ? [`En los textos hay fechas que no dio el equipo ni son el inicio o el fin de una actividad: ${escritas.join(", ")}.`] : []),
        ...contados.map((p) => `El plazo de «${p.actividad}» se contó desde el ${fechaLarga(diaIso(p.desde)!)}, que no lo dio el equipo ni es de una actividad.`),
      ];
      if (plan.cortadas.length && !corteDevuelto) {
        corteDevuelto = true;
        return { error: "No se cambió el archivo: el calendario empieza después que estas actividades y les cortaría la barra.", cortadas: plan.cortadas, siguiente: "Repite la llamada sin primerMes: el código empieza el calendario donde caben. Si el equipo pidió ese mes, repítela igual: el archivo sale con un aviso." };
      }
      if (dudas.length && !dudasDevueltas) {
        dudasDevueltas = true;
        return { error: "No se cambió el archivo: hay fechas sin respaldo.", dudas, fechas: plan.fechas, siguiente: "Corrige esas fechas y repite la llamada: las de una actividad van como {inicio 1.2} o {fin 1.2} y un plazo se cuenta desde el día del hecho. Si alguna sale de un documento, repítela igual: el archivo sale con un aviso." };
      }

      const avisos = [
        ...dudas,
        ...(plan.cortadas.length ? [`El calendario empieza después que estas actividades y su barra sale cortada o no sale: ${plan.cortadas.join(". ")}.`] : []),
        ...(plan.textosQuietos.length ? [`Hay textos dentro del calendario que no se movieron con su barra. ${plan.textosQuietos.join(". ")}.`] : []),
      ];
      const nombre = libro.doc.nombre.normalize("NFC").replace(/[/\\\0]/g, "_");
      const salida = `${pedido.nombreArchivo.replace(/\.xlsx$/i, "").replace(/[/\\\0]/g, "-")}.xlsx`;
      const codigo = scriptDeCronograma({ archivo: nombre, salida, textos, acomodarTextos: pedido.acomodarTextos ?? false, instrucciones: plan.instrucciones }, pedido);
      const copia = { nombre, bytes: libro.bytes };
      try {
        const r = await ejecutarPython({ codigo, archivos: [copia] }, abortSignal);
        if (r.estado !== "ok" || !r.archivos.length) {
          console.error("cambiarCronograma:", r.estado, r.error);
          cronogramas.set(libro.doc.id, "con codigo");
          return { error: "No se pudo cambiar este libro. Hazlo con ejecutarCodigo.", detalle: r.error.slice(-800) };
        }
        const graves = r.revision.flatMap((f) => f.graves);
        if (graves.length) {
          cronogramas.set(libro.doc.id, "con codigo");
          return { error: "No se entregó: al mover el cronograma quedaron fórmulas que dan error. Hazlo con ejecutarCodigo.", problemas: graves };
        }
        const script: CodigoGuardado = { codigo, archivosUsados: [libro.doc.nombre] };
        const entrega = await entregarRevisado(r.archivos, script, [copia], [...(pedido.ajustes ?? []), ...pedido.actividades], {
          // El script es de la aplicación: lo que falle en sus fórmulas no lo arregla Hugo con otras fechas, se avisa.
          avisos,
          formulas: r.revision.map((f) => ({ ...f, problemas: [], avisos: [...f.problemas, ...f.avisos] })),
        });
        const quedo = {
          fechas: plan.fechas,
          ...(plan.plazos.length && { plazos: plan.plazos }),
          ...(plan.antesDelCalendario.length && { antesDelCalendario: plan.antesDelCalendario }),
          ...(plan.seQuedaron.length && { seQuedaron: plan.seQuedaron, avisoSeQuedaron: "Iban antes que la que arrastra y no se movieron. Dilo en una frase." }),
          ...(plan.finSinPintar.length && { finSinPintar: plan.finSinPintar, avisoFinSinPintar: "Cada columna es un mes y ese último solo se toca unos días, así que no se pintó. Dilo en una frase." }),
          ...(plan.ajustadas.length && { ajustadas: plan.ajustadas, avisoAjustadas: "Estas fechas no las dio el equipo en el chat. Dile cuáles son y por qué las pusiste, o de qué documento salieron." }),
          ...(plan.yaPasaron.length && { yaPasaron: plan.yaPasaron, avisoYaPasaron: "Estas fechas no las dio el equipo y ya pasaron. Dile al equipo cuáles son y pídele confirmar si ocurrieron." }),
        };
        if (entrega.problemas) {
          return { error: "El Excel no se entregó: no cuadra con lo que dicen sus actividades.", problemas: entrega.problemas, ...quedo, siguiente: "Revisa las fechas que diste y repite cambiarCronograma. Si el equipo pidió justo eso, repítela igual: se entrega con un aviso." };
        }
        cronogramas.set(libro.doc.id, "entregado");
        const alturas = pedido.acomodarTextos ? "Cada actividad y cada texto que cambiaste quedó con el alto que necesita para que se lean completos." : "Los textos que cambiaste se leen completos y los demás quedaron como estaban. Si pidieron que se lean completos, repite la llamada con acomodarTextos.";
        return { documentos: [{ documento: libro.doc.nombre }], descargas: entrega.generados.map((g) => g.nombre), ...quedo, alturas, ...conPorRevisar(entrega.porRevisar), siguiente: "El archivo ya salió y la aplicación revisó sus barras y sus hojas: contesta con estas fechas, sin volver a abrirlo. No está en el expediente." };
      } catch (error) {
        if (abortSignal?.aborted) throw error;
        console.error("cambiarCronograma:", error);
        return { error: error instanceof SandboxNoDisponibleError ? "No se pudo cambiar el archivo en este momento. Dile al equipo qué fechas calculaste y que lo pida de nuevo." : "No se pudo preparar el archivo o guardar el resultado. Intenta una vez más.", fechas: plan.fechas };
      }
    },
  });

  return { leerCronograma, cambiarCronograma } satisfies ToolSet;
}
