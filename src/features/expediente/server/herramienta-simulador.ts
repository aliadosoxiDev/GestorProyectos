import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { rutaArchivo, type ArchivoHugo } from "@/features/conversaciones/documentos";
import { descargarOriginal } from "@/features/referencia/server/descarga-original";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { cotizarSimulador, type CotizacionSimulador } from "@/lib/ai/herramientas/simulador-acuerdo-marco";
import { camposVacios, llenarSimulador, SimuladorDistintoError } from "@/lib/documentos/llenar-simulador";
import { MIME_POR_EXTENSION_HOJA } from "@/lib/hojas-calculo";
import { subirArchivo } from "@/lib/storage";

const MAX_ENTREGAS = 60;
/** Proveedores que se le muestran a Hugo además del elegido. */
const MAX_PROVEEDORES = 5;

export const REGLA_SIMULADOR =
  "Si te piden cotizar o cuánto vale una cantidad de mobiliario, menaje o dotación escolar en un municipio, llama siempre a cotizarSimulador antes de responder. No multipliques los precios de consultar_acuerdo_marco ni contestes con su mínimo, mediana o máximo: esa herramienta solo te da el código. cotizarSimulador hace la misma cuenta del simulador de Dotaciones Escolares III de Colombia Compra Eficiente. Busca antes los códigos con consultar_acuerdo_marco y revisa que la composición corresponda a lo que pide el proyecto. " +
  "Si el catálogo no trae lo que pidieron, no cotices con un parecido: dilo en la primera frase, muestra los dos o tres ítems más cercanos con su código, qué son y qué les falta frente a lo pedido, y pregunta cuál usar o si prefieren cotizar con proveedores. No des ningún total hasta que el equipo elija. Un mueble que solo almacena no es uno que carga equipos. " +
  "El simulador elige un solo proveedor por segmento y región, el de menor total entre los que ofrecen todo el pedido. Di siempre la región, el proveedor, el subtotal, el IVA y el total. Por defecto cotiza en la región del departamento, y en la Región 8 Nacional, que sirve a todo el país, solo si allí nadie ofrece todo el pedido. Di también el total de la otra región y cuántos proveedores compiten en cada una, sin recomendar cambiarla solo por precio: el equipo elige. No expliques por qué una región sale más barata: la herramienta no trae la causa. Las estampillas que pases ya quedan dentro de los precios, el subtotal y el total: no las sumes otra vez. No uses esa cifra como promedio ni como cotización firmada: es el valor de referencia del acuerdo marco. " +
  "Si en este chat o en otro ya se cotizó y el equipo cambia algo (\"¿y si son 25?\", \"con 5 más\", \"¿y en la otra región?\"), cambia solo eso: repite en entregas todos los demás ítems y municipios, y manda anterior con la región, el total y los ítems de esa cotización. La herramienta conserva la región y calcula la diferencia. Empieza la respuesta con el nuevo total y la diferencia de comparacion, en una frase, y deja la otra región para después, en una línea. No calcules tú la diferencia ni el costo de lo que se agregó. " +
  "El catálogo solo trae mobiliario, menaje y dotación escolar. No tiene computadores, portátiles ni conectividad: no ofrezcas cotizarlos ahí aunque el alcance traiga sus cantidades. Agrupa las cantidades por municipio, salvo que el equipo pida una entrega por sede. Las cantidades salen del alcance vigente o las da el equipo. Antes de preguntar, mira el alcance: si trae las cantidades confirmadas de lo que piden, cotiza con ellas en todos sus municipios, con origenCantidades alcance_vigente, y di que salen de ahí y qué ítem del catálogo elegiste. No preguntes los municipios ni las sedes que ya están en el alcance. Si trae las sedes pero no la cantidad, pregunta solo eso, por ejemplo cuántos muebles van por sede. Si el equipo da una cantidad por sede, multiplícala por las sedes de cada municipio que trae el alcance en porMunicipio, sin contarlas otra vez en un Excel, y manda origenCantidades las_dio_el_equipo. Si no dijo a cuáles sedes, son todas las del alcance. Si no hay alcance o no trae lo que piden, pregunta cuántas unidades y de qué ítem. Si encontraste en el expediente una cifra que podría servir, propónla en la pregunta con su documento y lo que cuenta exactamente: una sede, un mueble o un equipo no son un aula. Solo cotiza con cifras del expediente si el equipo pidió tomarlas de ahí o ya confirmó la que propusiste. " +
  "Si el equipo pide llenar, armar, descargar o que le des el simulador, manda siempre archivo, aunque sea {}: sin ese campo no se genera nada. Si solo pregunta cuánto vale, no lo mandes. Los datos de la entidad, del contacto y de la entrega van solo si los leíste en el expediente o te los dio el equipo: un municipio, un horario o una fecha supuestos quedarían en un formato oficial. Los demás déjalos vacíos, nombra todos los de faltanEnElArchivo, sin omitir ninguno. El archivo trae la solicitud y la hoja ResumenCotizacion con precios, IVA y total, y se lee en Excel o en Google Sheets sin oprimir nada. Los valores los calcula Hugo, no la macro: para la cotización oficial alguien debe abrirlo en Excel de escritorio, habilitar las macros y oprimir el botón que la genera. " +
  "Si solo preguntan si tienes el simulador, contesta en dos o tres frases, sin hablar de otros acuerdos marco: que sí, qué cotiza de este proyecto (sus muebles o menaje, no los computadores), y termina con una pregunta que diga el número de sedes del alcance vigente y pida lo único que falte, como \"¿Lo cotizo para las 40 sedes del alcance? Dime cuántos muebles van por sede\". Si lo que se cotizaría no está entre los componentes del alcance, dilo ahí mismo. " +
  "Este cálculo no cambia el presupuesto del proyecto.";

const texto = (max: number) => z.string().trim().max(max).optional();
const entrada = z.object({
  correspondencia: z
    .enum(["es_lo_que_pidieron", "lo_eligio_el_equipo", "es_un_parecido"])
    .describe("Qué tan bien responden los códigos a lo pedido. es_lo_que_pidieron: cada ítem cumple todo lo que pidieron. lo_eligio_el_equipo: el equipo dio el código o escogió entre los que le mostraste. es_un_parecido: a alguno le falta algo de lo pedido, como la carga eléctrica, y el equipo no lo ha escogido."),
  origenCantidades: z
    .enum(["alcance_vigente", "las_dio_el_equipo", "el_equipo_pidio_tomarlas_del_expediente", "sin_confirmar"])
    .describe("De dónde salen las cantidades. alcance_vigente: son las del alcance confirmado, sin cambiarlas, y el código las compara. las_dio_el_equipo: están en un mensaje del equipo o confirmó las que propusiste. sin_confirmar: las encontraste, dedujiste o supusiste tú."),
  entregas: z
    .array(
      z.object({
        municipio: z.string().trim().min(2).max(80),
        departamento: z.string().trim().min(2).max(80).optional(),
        direccion: texto(200).describe("Dirección o sede de entrega, si se conoce."),
        items: z
          .array(z.object({ codigo: z.string().regex(/^\d{3}$/).describe("Código de tres dígitos del catálogo"), cantidad: z.number().int().positive().max(1_000_000) }))
          .min(1)
          .max(60),
      }),
    )
    .min(1)
    .max(MAX_ENTREGAS)
    .describe("Una por municipio, o una por sede si el equipo lo pide."),
  gravamenes: z
    .array(z.object({ nombre: z.string().trim().min(2).max(80), porcentaje: z.number().positive().max(0.5).describe("En fracción: 0.02 es 2 %") }))
    .max(8)
    .default([])
    .describe("Estampillas de la entidad compradora, solo si el equipo o el expediente las dan."),
  region: texto(40).describe('Solo si el equipo elige una, por ejemplo "Región 1". Sin ella se cotiza en la de anterior o, si no hay, en la del departamento.'),
  anterior: z
    .object({
      region: z.string().trim().min(1).max(40).describe("La región de la que salió ese total"),
      total: z.number().positive().describe("El total con IVA que se le dio al equipo"),
      items: z.array(z.object({ codigo: z.string().regex(/^\d{3}$/), cantidad: z.number().int().positive() })).min(1).max(60).describe("Todos los ítems que tenía, con su cantidad"),
    })
    .optional()
    .describe("Obligatorio si el equipo cambia una cotización que ya se le dio: los datos de esa cotización, como están en el chat."),
  archivo: z
    .object({
      entidad: texto(200), direccionEntidad: texto(200), municipioEntidad: texto(80), comprador: texto(150), contacto: texto(150),
      correo: z.email().optional(), telefono: z.string().regex(/^\d{10}$/).optional().describe("Diez dígitos, sin espacios"),
      fechaInicio: z.iso.date().optional().describe("Inicio estimado, AAAA-MM-DD"), horario: texto(150),
      instalada: z.boolean().optional().describe("Si se requiere instalada la dotación"),
    })
    .optional()
    .describe("Obligatorio si el equipo pide el simulador (lléname, dame, arma, descarga el simulador): manda {} si no conoces ningún dato. Cada dato debe estar escrito en el expediente, en la ficha o en un mensaje del equipo. Si no lo has leído ahí, omite el campo: no lo deduzcas del municipio del proyecto ni pongas un ejemplo. Con {} el archivo sale igual."),
});

const resumen = (c: CotizacionSimulador) => ({
  region: c.region, proveedor: c.proveedor, subtotal: c.subtotal, iva: c.iva, total: c.total,
  proveedoresConTodo: c.proveedores.length,
  otrosProveedores: c.proveedores.filter((p) => p.nombre !== c.proveedor).slice(0, MAX_PROVEEDORES),
});

/** "Región 8 Nacional" y "Región 8 - Nacional" son la misma: manda el número. */
const numeroRegion = (region: string) => region.match(/\d+/)?.[0] ?? region.trim().toLowerCase();

type Anterior = NonNullable<z.infer<typeof entrada>["anterior"]>;

/** El cambio frente a la cotización que el equipo ya tenía, y los ítems de ella que el pedido nuevo no trae. */
function comparar(anterior: Anterior, elegidas: readonly CotizacionSimulador[]) {
  const total = Math.round(elegidas.reduce((t, c) => t + c.total, 0) * 100) / 100;
  const diferencia = Math.round((total - anterior.total) * 100) / 100;
  const regiones = [...new Set(elegidas.map((c) => c.region))];
  const pedidos = new Set(elegidas.flatMap((c) => c.entregas.flatMap((e) => e.lineas.map((l) => l.codigo))));
  const ausentes = anterior.items.filter((i) => !pedidos.has(i.codigo));
  return {
    totalAnterior: anterior.total, totalNuevo: total, diferenciaConIva: diferencia,
    porcentaje: `${((diferencia / anterior.total) * 100).toFixed(1).replace(".", ",")} %`,
    region: regiones.join(" y "),
    ...(regiones.some((r) => numeroRegion(r) !== numeroRegion(anterior.region)) && {
      aviso: `No es la misma región: la anterior era en ${anterior.region}. La diferencia mezcla el cambio de región con el del pedido. Dilo.`,
    }),
    ...(ausentes.length > 0 && {
      itemsQueYaNoEstan: `El pedido nuevo no trae ${ausentes.map((i) => `el ítem ${i.codigo} (${i.cantidad})`).join(", ")}, que sí estaba. Si el equipo no pidió quitarlo, vuelve a cotizar con él antes de responder.`,
    }),
  };
}

/** Los ítems sumados por zona, que es lo que cambia el precio, y el subtotal de cada entrega. Línea por línea no cabe con muchas sedes. */
function detalle(c: CotizacionSimulador) {
  const items = new Map<string, { codigo: string; nombre: string; zona: number; precioSinIva: number; cantidad: number; valor: number }>();
  for (const { zona, lineas } of c.entregas) {
    for (const { codigo, nombre, precioMaximo, cantidad, valor } of lineas) {
      const previo = items.get(`${codigo}-${zona}`);
      items.set(`${codigo}-${zona}`, {
        codigo, nombre, zona, precioSinIva: precioMaximo,
        cantidad: (previo?.cantidad ?? 0) + cantidad, valor: Math.round(((previo?.valor ?? 0) + valor) * 100) / 100,
      });
    }
  }
  return {
    items: [...items.values()],
    entregas: c.entregas.map(({ municipio, zona, lineas }) => ({ municipio, zona, subtotal: Math.round(lineas.reduce((t, l) => t + l.valor, 0) * 100) / 100 })),
  };
}

/** El simulador vacío que el equipo subió a la biblioteca: el más reciente. */
async function plantillaSimulador() {
  const { documentos } = await obtenerIndice();
  const doc = documentos.findLast((d) => /\.xlsm$/i.test(d.archivo) && /dotaci[oó]n(?:es)?[\s_]*escolar/i.test(`${d.archivo} ${d.titulo}`.normalize("NFC")));
  return doc ? descargarOriginal(doc) : null;
}

/** La cotización del simulador de Dotaciones Escolares III y, si el equipo lo pide, el archivo oficial con la solicitud llena. */
export function herramientaSimulador({
  proyectoId,
  agregarDescargas,
  cotejarAlcance,
}: {
  proyectoId: string;
  agregarDescargas: (archivos: readonly ArchivoHugo[]) => void;
  /** Compara el pedido con el alcance del proyecto. Lo pone quien arma el turno: el expediente no conoce el alcance. */
  cotejarAlcance: (entregas: z.infer<typeof entrada>["entregas"], tomadasDelAlcance: boolean) => Promise<{ error: string } | { avisos: string[] }>;
}) {
  return {
    cotizarSimulador: tool({
      description:
        "Cotiza cantidades del Acuerdo Marco Dotaciones Escolares III con la cuenta del simulador de Colombia Compra Eficiente, por segmento y región, con gravámenes e IVA. " +
        "Con archivo entrega además el simulador oficial (.xlsm) con la solicitud y el resumen de precios llenos, uno por segmento.",
      inputSchema: entrada,
      execute: async ({ correspondencia, origenCantidades, entregas, gravamenes, region: pedida, anterior, archivo }) => {
        if (correspondencia === "es_un_parecido") {
          return { error: "No se cotizó: el catálogo no trae lo que pidieron y el equipo no ha escogido un ítem parecido. No des un total. Muéstrale los dos o tres más cercanos con su código y qué les falta, y pregúntale cuál usar o si prefiere cotizar con proveedores." };
        }
        if (origenCantidades === "sin_confirmar") {
          return { error: "No se cotizó: el equipo no ha dado ni confirmado las cantidades. Mira si el alcance vigente las trae. Si no, pregúntale cuántas unidades de qué ítem. Si viste una cifra en el expediente, propónla con su documento y di qué cuenta exactamente." };
        }
        const cotejo = await cotejarAlcance(entregas, origenCantidades === "alcance_vigente");
        if ("error" in cotejo) return cotejo;
        const porcentaje = gravamenes.reduce((t, g) => t + g.porcentaje, 0);
        let resultados: ReturnType<typeof cotizarSimulador>;
        try {
          resultados = cotizarSimulador(entregas.map(({ municipio, departamento, items }) => ({ municipio, departamento, lineas: items })), porcentaje);
        } catch (error) {
          return { error: error instanceof Error ? error.message : "No se pudo cotizar" };
        }
        // Un cambio sobre lo ya cotizado se queda en su región: en otra, la diferencia no dice nada.
        const region = pedida || anterior?.region;
        const elegidas = resultados.map((r) => (region ? r.cotizaciones.find((c) => numeroRegion(c.region) === numeroRegion(region)) : r.cotizaciones[0]));
        const completas = elegidas.filter((c) => c !== undefined);
        const segmentos = resultados.map((r, i) => {
          const elegida = elegidas[i];
          return {
            segmento: r.segmento,
            ...(elegida
              ? { cotizacion: resumen(elegida), ...detalle(elegida) }
              : { error: region ? `Nadie ofrece todo el pedido en ${region}.` : "Ningún proveedor ofrece todo el pedido. Sepáralo en grupos de ítems." }),
            otrasRegiones: r.cotizaciones.filter((c) => c !== elegida).map(resumen),
            regionesSinOferta: r.sinOferta,
          };
        });
        const base = {
          fuente: "Simulador de Dotaciones Escolares III, Colombia Compra Eficiente (CCE-SNG-AMP-001-2024)",
          // Primero, para que la respuesta empiece por el cambio.
          ...(anterior && completas.length === elegidas.length && { comparacion: comparar(anterior, completas) }),
          ...(cotejo.avisos.length > 0 && { avisosAlcance: cotejo.avisos }),
          segmentos,
          gravamenes: gravamenes.length
            ? `Ya incluidos en precios, subtotal, IVA y total: ${gravamenes.map((g) => `${g.nombre} ${Number((g.porcentaje * 100).toFixed(2))} %`).join(", ")}. No los sumes otra vez.`
            : "Ninguno: la cotización va sin estampillas.",
          // Cada segmento es otra cotización: el total del pedido solo existe si todos se pudieron cotizar.
          ...(completas.length === elegidas.length && { total: Math.round(completas.reduce((t, c) => t + c.total, 0) * 100) / 100 }),
        };
        if (!archivo) return base;

        try {
          const plantilla = await plantillaSimulador();
          if (!plantilla) {
            return { ...base, avisoArchivo: "Falta el simulador vacío. Un administrador debe subirlo en la página Biblioteca de la app, en la carpeta Precios. No sirve subirlo al expediente ni con el botón + del chat. Es el .xlsm de Dotaciones Escolares III, sin llenar, como se descarga de Colombia Compra." };
          }
          const generados: ArchivoHugo[] = [];
          let faltan: string[] = [];
          for (const cotizacion of elegidas) {
            if (!cotizacion) continue;
            // Las entregas de un segmento son las que tienen ítems suyos, en el mismo orden del pedido.
            const codigos = cotizacion.entregas.map((e) => new Set(e.lineas.map((l) => l.codigo)));
            let desde = 0;
            const direcciones = codigos.map((propios) => {
              while (!entregas[desde].items.some((i) => propios.has(i.codigo))) desde++;
              return entregas[desde++].direccion;
            });
            const datos = { ...archivo, direcciones, gravamenes };
            faltan = [...new Set([...faltan, ...camposVacios(datos)])];
            const { bytes } = await llenarSimulador(plantilla, cotizacion, datos);
            const segmento = cotizacion.segmento.match(/^\d+/)?.[0] ?? "1";
            const generado: ArchivoHugo = { carpeta: proyectoId, archivo: `${crypto.randomUUID()}-simulador-dotacion-escolar-segmento-${segmento}.xlsm` };
            await subirArchivo(rutaArchivo(generado), bytes, MIME_POR_EXTENSION_HOJA.xlsm);
            generados.push(generado);
          }
          agregarDescargas(generados);
          const puestos = Object.entries(archivo).flatMap(([campo, valor]) => (valor === undefined || valor === "" ? [] : [`${campo}: ${valor}`]));
          return {
            ...base,
            descargas: generados.length,
            ...(puestos.length && { datosEscritos: `Escribiste en el archivo ${puestos.join(", ")}. Di de dónde salió cada uno. Si alguno lo supusiste, vuelve a llamar la herramienta sin él.` }),
            ...(faltan.length && { faltanEnElArchivo: `Quedaron vacíos ${faltan.length} campos que exige el botón de Excel. Nómbralos todos en tu respuesta: ${faltan.join(", ")}.` }),
            siguiente: "Los valores están en la hoja ResumenCotizacion. Para la cotización oficial, completar lo que falte y oprimir en Excel de escritorio el botón que la genera.",
          };
        } catch (error) {
          console.error("cotizarSimulador:", error);
          return { ...base, avisoArchivo: error instanceof SimuladorDistintoError ? error.message : "No se pudo llenar el simulador. La cotización sí es válida." };
        }
      },
    }),
  };
}
