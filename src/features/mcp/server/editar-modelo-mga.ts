import "server-only";
import { conIdsCompletos, idsDe, sinCorchetes } from "@/features/agentes/domain/ids";
import { mismoValor } from "@/features/agentes/domain/edicion";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ModeloMga } from "@/db/schema";
import { obtenerContextoFase } from "@/features/agentes/data/obtener-contexto-fase";
import { verificarCita } from "@/features/agentes/server/cita-expediente";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { municipiosDelProyecto } from "@/features/catalogos/territorios";
import { obtenerProductosDnp } from "@/features/mga/data/obtener-productos-dnp";
import { codigosDnp, revisarCoherencia } from "@/features/mga/domain/coherencia";
import { datosDelModelo, datoEn, type OperacionModelo } from "@/features/mga/domain/operaciones";
import { revisarReferencias } from "@/features/mga/domain/referencias";
import { partidasQueNoEstan } from "@/features/presupuesto/domain/costos-cadena";
import { fragmentoTraeNumero } from "@/features/mga/domain/respaldo";
import { operarModelo } from "@/features/mga/operar";
import { operacionEstructuralSchema, rutaDatoSchema, valorDatoSchema } from "@/features/mga/schemas";
import { cambio, cita, pedidoExplicito, versionEsperada } from "./cambios-claude";
import { deProyecto } from "./herramienta-mcp";

const bloques = {
  identificacion: [
    "texto",
    "agregarNodo",
    "cambiarNodo",
    "agregarObjetivo",
    "cambiarObjetivo",
    "agregarSitio",
    "cambiarSitio",
    "agregarParticipante",
    "cambiarParticipante",
    "agregarCaracteristica",
    "cambiarCaracteristica",
    "localizacion",
    "agregarAlineacion",
    "cambiarAlineacion",
  ],
  cadena: ["agregarProducto", "cambiarProducto", "agregarIndicador", "cambiarIndicador", "agregarActividad", "cambiarActividad"],
  preparacion: [
    "evaluacion",
    "agregarAlternativa",
    "cambiarAlternativa",
    "agregarNecesidad",
    "cambiarNecesidad",
    "operacion",
    "agregarBeneficio",
    "cambiarBeneficio",
    "agregarRiesgo",
    "cambiarRiesgo",
  ],
  programacion: ["agregarFuente", "cambiarFuente", "agregarFocalizacion", "cambiarFocalizacion", "agregarSeguimiento", "cambiarSeguimiento"],
  retirar: ["quitar"],
  cifras: ["fijarDato"],
};
const fijar = z.strictObject({ op: z.literal("fijarDato"), ruta: rutaDatoSchema, valor: valorDatoSchema, cita });
const esquema = z.object({
  versionEsperada,
  pedidoExplicito,
  bloque: z.enum(Object.keys(bloques) as [keyof typeof bloques, ...(keyof typeof bloques)[]]),
  operaciones: z
    .array(z.looseObject({ op: z.string() }))
    .min(1)
    .max(10)
    .describe("Campos por bloque en leerModeloMga. Para cifras usa fijarDato con ruta, valor y cita {documento, fragmento}."),
});
export function guiaModelo() {
  return {
    bloques,
    operaciones: operacionEstructuralSchema.options.filter((o) => Object.values(bloques).flat().includes(o.shape.op.value)).map((o) => z.toJSONSchema(o)),
    fijarDato: z.toJSONSchema(fijar),
    limites:
      "Puedes proponer años del horizonte, probabilidad e impacto sin cita como criterio de Claude. La vigencia de una fuente requiere cita {documento, fragmento}. En evaluacion solo cambia anioInicio u horizonteAnios. No cambies confirmaciones. Sin coordenadas ni códigos de seguimiento, que no se pueden verificar. Para códigos de producto e indicador usa buscarCatalogoDnp.",
  };
}

async function operacionesDe(id: string, usuario: string, datos: z.infer<typeof esquema>) {
  const versiones: string[] = [];
  const operaciones: OperacionModelo[] = [];
  const cifras: z.infer<typeof fijar>[] = [];
  const soportes: { indice: number; numeros: number[]; cita: z.infer<typeof cita> }[] = [];
  const referencias: string[] = [];
  const criterios: string[] = [];
  for (const [i, entrada] of datos.operaciones.entries()) {
    if (!bloques[datos.bloque].includes(entrada.op)) return { error: "operaciones." + i + ": revisa el bloque en leerModeloMga." };
    if (entrada.op === "fijarDato") {
      const r = fijar.safeParse(entrada);
      if (!r.success) return { error: "operaciones." + i + ": " + r.error.message };
      cifras.push(r.data);
      continue;
    }
    const tipo = operacionEstructuralSchema.options.find((o) => o.shape.op.value === entrada.op);
    const { cita: soporte, ...estructura } = entrada;
    const r = tipo?.strict().safeParse(estructura);
    if (!r?.success) return { error: "operaciones." + i + ": " + r?.error.message };
    const op = r.data;
    if (("coordenadas" in op && op.coordenadas !== undefined) || ("codigoDnp" in op && op.codigoDnp && op.op.endsWith("Seguimiento")))
      return { error: "operaciones." + i + ": no hay cotejo de coordenadas o de códigos de seguimiento. Usa la app." };
    const numeros = Object.values(op)
      .flat()
      .filter((n): n is number => typeof n === "number");
    if (op.op === "evaluacion" && (op.metodo !== undefined || op.parametros !== undefined))
      return { error: "En evaluacion solo se permite anioInicio y horizonteAnios." };
    if (numeros.length && soporte == null && ("anios" in op || "probabilidad" in op || "impacto" in op || op.op === "evaluacion")) {
      const detalle = Object.entries(op)
        .filter(([, v]) => typeof v === "number" || Array.isArray(v))
        .map(([k, v]) => k + " " + String(v))
        .join(", ");
      criterios.push("Criterio de Claude, operación " + (i + 1) + " (" + op.op + "): " + detalle + ".");
    } else if (numeros.length) {
      const validada = cita.safeParse(soporte);
      if (!validada.success) return { error: "operaciones." + i + ": cita el fragmento con los años o valores del riesgo." };
      soportes.push({ indice: i, numeros, cita: validada.data });
    }
    operaciones.push(op);
  }
  if (soportes.length) {
    const r = await lecturasDeCitas(
      id,
      soportes.map((s) => s.cita),
    );
    if (r.errores.length) return { error: r.errores.map((e) => e.error).join(" ") };
    for (const [i, s] of soportes.entries()) {
      const v = verificarCita(r.documentos, r.lecturas, r.citas[i], [s.numeros[0]]);
      if ("error" in v) return { error: "operaciones." + s.indice + ": " + v.error };
      if (s.numeros.some((n) => !fragmentoTraeNumero(v.cita.fragmento, n))) return { error: "operaciones." + s.indice + ": faltan cifras en el fragmento." };
      versiones.push(v.cita.versionId);
      referencias.push("Operación " + (s.indice + 1) + ", " + v.cita.documento + ": " + v.cita.fragmento);
    }
  }
  if (cifras.length) {
    const r = await lecturasDeCitas(
      id,
      cifras.map((c) => c.cita),
    );
    if (r.errores.length) return { error: r.errores.map((e) => e.error).join(" ") };
    for (const [i, { ruta, valor }] of cifras.entries()) {
      const v = verificarCita(r.documentos, r.lecturas, r.citas[i], [typeof valor === "number" ? valor : valor.cantidad]);
      if ("error" in v) return { error: "operaciones." + i + ": " + v.error };
      if (typeof valor === "object" && !fragmentoTraeNumero(v.cita.fragmento, valor.anio))
        return { error: "operaciones." + i + ": la cita no trae el año de la magnitud." };
      versiones.push(v.cita.versionId);
      operaciones.push({ op: "fijarDato", ruta, valor, respaldo: { tipo: "con_fuente", cita: { ...v.cita, claudePor: usuario } } });
    }
  }
  return { operaciones, versiones, referencias, criterios };
}

function protegerConfirmadas(antes: ModeloMga, despues: ModeloMga) {
  return datosDelModelo(antes)
    .filter((c) => c.dato.respaldo.tipo === "confirmado" && !mismoValor(datoEn(despues, c.ruta), c.dato))
    .map((c) => c.nombre);
}

export const editarModeloMga = deProyecto(
  {
    nombre: "editarModeloMga",
    titulo: "Editar un bloque del modelo MGA",
    descripcion: "Solo por pedido explícito. Lee versión, ids, bloques y operaciones en leerModeloMga. No confirma cifras. Devuelve la coherencia.",
    escribe: true,
    idempotente: true,
    esquema,
  },
  async (id, entrada, usuario) => {
    const datos = esquema.parse(entrada);
    const solicitud = cambio(id, usuario, "modelo", datos);
    const previa = await solicitud.previa();
    if (previa) return previa;
    const contexto = await obtenerContextoFase(id);
    if (!contexto?.modelo || contexto.modelo.version !== datos.versionEsperada)
      return { error: "Falta el modelo o cambió la versión. Vuelve a leerModeloMga." };
    const antes = contexto.modelo.modelo;
    const r = await operacionesDe(id, usuario, datos);
    if ("error" in r) return r;
    const ajenos = partidasQueNoEstan(r.operaciones, contexto.presupuesto?.presupuesto ?? null);
    if (ajenos.length) return { error: "No son ítems del presupuesto: " + ajenos.join(", ") + ". Sus ids están en leerModeloMga." };
    const ids = idsDe(antes);
    const operaciones = r.operaciones.map((op) =>
      op.op === "fijarDato" ? { ...op, ruta: conIdsCompletos(sinCorchetes(op.ruta), ids) } : conIdsCompletos(sinCorchetes(op), ids),
    );
    const resultado = operarModelo(antes, operaciones, { autor: null, ahora: new Date(), nuevoId: randomUUID });
    if ("error" in resultado) return resultado;
    const { modelo, cambios, nuevos } = resultado;
    const problemas = revisarReferencias(modelo);
    if (problemas.length) return { error: problemas.join(" ") };
    const protegidas = protegerConfirmadas(antes, modelo);
    if (protegidas.length) return { error: "Estas cifras están confirmadas. Revísalas en la app: " + protegidas.join(", ") };
    const catalogo = await obtenerProductosDnp(codigosDnp(modelo));
    for (const p of modelo.preparacion.productos) {
      const previo = antes.preparacion.productos.find((a) => a.id === p.id);
      const producto = p.codigoDnp ? catalogo.get(p.codigoDnp) : null;
      if (p.codigoDnp && p.codigoDnp !== previo?.codigoDnp && !producto?.vigente)
        return { error: "Producto DNP inexistente o retirado: " + p.codigoDnp + ". Usa buscarCatalogoDnp." };
      for (const i of p.indicadores) {
        const anterior = previo?.indicadores.find((a) => a.id === i.id);
        if (
          i.codigoDnp &&
          (anterior?.codigoDnp !== i.codigoDnp || p.codigoDnp !== previo?.codigoDnp) &&
          !producto?.indicadores.some((a) => a.codigo === i.codigoDnp)
        )
          return { error: "Indicador DNP ajeno al producto: " + i.codigoDnp + ". Usa buscarCatalogoDnp." };
      }
    }
    const coherencia = revisarCoherencia(modelo, {
      municipios: municipiosDelProyecto(contexto.proyecto),
      linea: contexto.proyecto.lineaInversion,
      presupuesto: contexto.presupuesto?.presupuesto ?? null,
      catalogo,
      alcance: contexto.alcanceModelo,
    });
    const guardado = await solicitud.aplicar(
      { tipo: "modelo", proyectoId: id, antes, despues: modelo, cambios },
      [...cambios, ...r.referencias, ...r.criterios].join("\n"),
      {
        versiones: r.versiones,
      },
    );
    return "guardado" in guardado
      ? {
          ...guardado,
          nuevos,
          cambios,
          coherencia,
          criterios: r.criterios,
          avisoCitas: "Se comprueba el número en la cita. Verifica su significado y su unidad. La prosa libre no se coteja.",
        }
      : guardado;
  },
);
