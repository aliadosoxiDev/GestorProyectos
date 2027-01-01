import "server-only";
import { z } from "zod";
import type { FuenteCifra, Presupuesto, Cronograma } from "@/db/schema";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { verificarCita } from "@/features/agentes/server/cita-expediente";
import { obtenerInsumosPresupuesto } from "@/features/presupuesto/data/obtener-insumos-presupuesto";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { alcanceConRevision } from "@/features/presupuesto/data/obtener-alcance-presupuesto";
import { cantidadesDistintas, componenteDelAlcance, conTotal, type AlcancePresupuesto } from "@/features/presupuesto/domain/alcance-presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { IVA_INCLUIDO } from "@/features/presupuesto/domain/cotejo-precios";
import { propuestaClaude } from "./propuesta-claude";
import { propuestaCronogramaSchema, type PropuestaCronograma } from "@/features/presupuesto/domain/propuesta-cronograma";
import { prepararPropuesta, prepararCronograma, integrarEquipo, cerrarArmado } from "@/features/presupuesto/server/armado";
import { motivoParaNoArmar } from "@/features/presupuesto/server/lanzar-armado";
import { fotoArmado } from "@/features/presupuesto/domain/foto-armado";
import { deProyecto } from "./herramienta-mcp";
import { cambioPresupuesto, cambio, versionEsperada } from "./cambios-claude";

// La guía da el detalle. El servidor valida también los objetos interiores antes de calcular.
const esquema = z.object({
  versionEsperada,
  rehacerPorPedidoExplicito: z.boolean(),
  propuesta: z
    .looseObject({
      alcance: z.string(),
      componentes: z.array(z.looseObject({ nombre: z.string(), partidas: z.array(z.looseObject({ concepto: z.string() })).min(1) })).min(1),
    })
    .describe("Todos los campos de propuesta de leerGuiaPresupuesto, sin totales."),
  cronograma: propuestaCronogramaSchema,
});
async function comprobar(id: string, p: z.infer<typeof propuestaClaude>, plan: PropuestaCronograma, alcance: AlcancePresupuesto | null) {
  const pruebas: { campo: string; documento: string; fragmento?: string; numeros: number[]; iva?: string }[] = [];
  function exigir(campo: string, ref: string | null, valor: number | null, porcentaje = false, iva?: string) {
    if (valor === null) return;
    const [documento, ...resto] = (ref ?? "").split("|");
    pruebas.push({
      campo,
      iva,
      documento: documento.trim(),
      fragmento: resto.join("|").trim() || undefined,
      numeros: porcentaje ? [valor, Math.round(valor * 10000) / 100] : [valor],
    });
  }
  for (const c of p.componentes)
    for (const a of c.partidas) {
      const bien = componenteDelAlcance(alcance, a.bienDelAlcance);
      // El total confirmado ya tiene respaldo. Una parte del total necesita su propia cita.
      if (bien && conTotal(bien) && !bien.porConfirmar && (a.cantidad === null || a.cantidad === bien.cantidad)) {
        a.cantidad = bien.cantidad;
        a.referenciaCantidad = null;
      } else exigir(a.concepto + ".cantidad", a.referenciaCantidad, a.cantidad);
      exigir(a.concepto + ".valorUnitario", a.referenciaPrecio, a.valorUnitario, false, a.iva);
      if (a.flete) {
        a.referenciaFlete ??= a.referenciaPrecio;
        exigir(a.concepto + ".flete", a.referenciaFlete, a.flete);
      }
      for (const q of a.cotizaciones) exigir(a.concepto + "." + q.proveedor, q.referencia, q.valorUnitario, false, q.iva);
    }
  // En la tabla las cifras de un grupo comparten fuente. Conserva todas las referencias usadas.
  function grupo(
    etiqueta: string,
    origen: { referencia: string | null },
    campos: Record<string, unknown>,
    referencias?: Record<string, string | undefined>,
    usadas = new Set<string>(),
  ) {
    for (const [campo, valor] of Object.entries(campos)) {
      if (typeof valor !== "number") continue;
      const ref = referencias?.[campo] ?? origen.referencia;
      exigir(etiqueta + "." + campo, ref, valor, campo.startsWith("porcentaje") || campo === "dedicacion");
      if (ref) usadas.add(ref);
    }
    return usadas;
  }
  const unir = (refs: Set<string>) => [...refs].join("\n") || null;
  for (const nombre of ["gerencia", "interventoria"] as const) {
    const e = p[nombre];
    if (!e) continue;
    for (const i of e.integrantes) i.referencia = unir(grupo(i.rol, i, i, i.referencias));
    const refs = grupo(nombre, e, e, e.referencias);
    e.referencia = unir(grupo(nombre + ".logisticos", e, e.logisticos, e.logisticos.referencias, refs));
  }
  if (p.aiu) p.aiu.referencia = unir(grupo("aiu", p.aiu, p.aiu, p.aiu.referencias));
  if (p.polizas) exigir("polizas", p.polizas.referencia, p.polizas.valor);
  const f = p.encargoFiduciario;
  if (f) f.referencia = unir(grupo("fiducia", f, f, f.referencias));
  if (p.porcentajeContingente) exigir("contingente", p.referenciaContingente, p.porcentajeContingente, true);
  for (const a of plan.actividades)
    if (a.referencia !== null) for (const campo of ["mesInicio", "semanaInicio", "semanas"] as const) exigir(a.nombre + "." + campo, a.referencia, a[campo]);
  const conDocumento = pruebas.filter((t) => t.documento);
  const r = await lecturasDeCitas(id, conDocumento);
  const errores = pruebas.filter((t) => !t.documento).map((t) => t.campo + ": falta el documento y la frase con la cifra.");
  const versiones: string[] = [];
  for (const [i, t] of r.citas.entries()) {
    const completo = !t.iva && t.campo.endsWith(".dedicacion") && t.numeros[0] === 1 && /\btiempo\s+completo\b/iu.test(t.fragmento ?? "");
    const v = verificarCita(r.documentos, r.lecturas, t, completo ? [] : t.numeros);
    if ("error" in v) errores.push(t.campo + ": " + v.error);
    else if (v.cita.documento !== conDocumento[i].documento) errores.push(t.campo + ": usa el nombre exacto " + v.cita.documento);
    else if (t.iva && t.iva !== "incluido" && IVA_INCLUIDO.test(v.cita.fragmento))
      errores.push(t.campo + ": el fragmento dice IVA incluido. Copia el valor impreso y declara iva incluido.");
    else versiones.push(v.cita.versionId);
  }
  return { errores: [...errores, ...r.errores.map((e) => e.error)], versiones };
}

// Antes de conservar lo previo, para no atribuirle a Claude las ediciones del equipo.
function atribuir(p: Presupuesto, plan: Cronograma, usuario: string) {
  function marcar(f?: FuenteCifra | null) {
    if (f?.origen === "expediente") f.claudePor = usuario;
  }
  for (const c of p.componentes)
    for (const a of c.partidas) {
      marcar(a.fuenteCantidad);
      marcar(a.fuentePrecio);
      marcar(a.fuenteFlete);
    }
  for (const e of [p.gerencia, p.interventoria]) {
    marcar(e?.fuente);
    for (const i of e?.integrantes ?? []) marcar(i.fuente);
  }
  marcar(p.aiu?.fuente);
  marcar(p.polizas?.fuente);
  marcar(p.encargoFiduciario?.fuente);
  marcar(p.fuenteContingente);
  for (const a of plan.actividades) {
    if (a.fuente?.origen === "calculado") {
      a.fuente.claudePor = usuario;
      a.fuente.referencia = "Criterio de Claude";
    } else marcar(a.fuente);
  }
}
export const entregarPresupuesto = deProyecto(
  {
    nombre: "entregarPresupuesto",
    titulo: "Guardar presupuesto y cronograma",
    escribe: true,
    idempotente: true,
    descripcion:
      "Lee primero leerGuiaPresupuesto. Primer armado o reemplazo solo por pedido explícito. Se deshace desde el chat. Cita cada costo y cantidad salvo el alcance confirmado. Con referencia null propones el plazo como criterio de Claude.",
    esquema,
  },
  async (id, entrada, usuario) => {
    const datos = esquema.parse(entrada);
    const validada = propuestaClaude.safeParse(datos.propuesta);
    if (!validada.success)
      return { error: "Revisa los campos de leerGuiaPresupuesto.", errores: validada.error.issues.map((i) => i.path.join(".") + ": " + i.message) };
    const propuesta = validada.data;
    const solicitud = cambio(id, usuario, "presupuesto", { ...datos, propuesta });
    const previa = await solicitud.previa();
    if (previa) return previa;
    const fila = await obtenerPresupuesto(id);
    if ((fila?.version ?? 0) !== datos.versionEsperada || fila?.estado === "armando") return cambioPresupuesto;
    if (fila?.presupuesto && !datos.rehacerPorPedidoExplicito)
      return { error: "Ya existe. Usa corregirPresupuesto o pide autorización explícita para rehacerlo." };
    const motivo = await motivoParaNoArmar(id);
    if (motivo) return { error: motivo };
    const [insumos, { alcance, revision }] = await Promise.all([obtenerInsumosPresupuesto(id), alcanceConRevision(id)]);
    if (!insumos) return cambioPresupuesto;
    for (const a of datos.cronograma.actividades) {
      if (
        !Number.isInteger(a.semanas) ||
        a.semanas < 1 ||
        !Number.isInteger(a.mesInicio) ||
        a.mesInicio < 0 ||
        !Number.isInteger(a.semanaInicio) ||
        a.semanaInicio < 1 ||
        a.semanaInicio > 4
      )
        return { error: a.nombre + ": usa mes desde 0, semana de 1 a 4 y duración en semanas enteras positivas." };
    }
    if (!datos.cronograma.actividades.length) return { error: "Faltan actividades en el cronograma." };
    for (const c of propuesta.componentes)
      for (const a of c.partidas) {
        if (!a.bienDelAlcance && componenteDelAlcance(alcance, a.concepto)) a.bienDelAlcance = a.concepto;
        if (a.bienDelAlcance && !componenteDelAlcance(alcance, a.bienDelAlcance))
          return { error: a.concepto + ": bienDelAlcance no existe. Revisa leerGuiaPresupuesto." };
        if (a.cantidadEstimada) return { error: a.concepto + ": no se aceptan cantidades estimadas. Usa null y cantidadEstimada false." };
      }
    const { errores, versiones } = await comprobar(id, propuesta, datos.cronograma, alcance);
    if (errores.length) return { error: "No se guardó. Revisa las citas.", errores };
    const usage = { entrada: 0, salida: 0 };
    const preparado = await prepararPropuesta(insumos, alcance, { propuesta, modelo: "Claude", omitidos: [], usage }, async () => ({ pares: [], usage }));
    for (const a of datos.cronograma.actividades)
      if (a.componenteId !== null) {
        const coincidencias = preparado.presupuesto.componentes.filter((c) => c.nombre === a.componenteId || c.id === a.componenteId);
        if (coincidencias.length !== 1) return { error: a.nombre + ": componenteId ausente o ambiguo." };
        a.componenteId = coincidencias[0].id;
      }
    const plan = prepararCronograma(insumos, preparado, datos.cronograma);
    atribuir(preparado.presupuesto, plan, usuario);
    const integrado = await integrarEquipo(id, preparado.presupuesto, plan, preparado.lugar, alcance);
    if ((integrado.actual?.version ?? 0) !== datos.versionEsperada) return cambioPresupuesto;
    const final = integrado.cotizado.presupuesto;
    if (!final.componentes.some((c) => c.partidas.length) || cantidadesDistintas(final, alcance).length)
      return { error: "Sin partidas o con cantidades que contradicen el alcance. Revisa leerGuiaPresupuesto." };
    const reconstruccion = insumos.proyecto.modalidad === "oxi_reconstruccion";
    const criterios = integrado.cronograma.actividades
      .filter((a) => a.fuente?.origen === "calculado" && a.fuente.claudePor === usuario)
      .map(
        (a) =>
          "Criterio de Claude, " +
          a.nombre +
          ": mes " +
          Math.floor(a.inicio / 4) +
          ", semana " +
          ((a.inicio % 4) + 1) +
          ", duración en semanas " +
          a.semanas +
          ".",
      );
    const observaciones = [
      ...criterios,
      ...preparado.observaciones,
      ...datos.cronograma.observaciones,
      ...preparado.faltan,
      "No hubo búsqueda externa de precios ni revisión de duplicados por un modelo. Verifica que cada cita corresponda al concepto y a la unidad.",
      ...(reconstruccion ? ["No se generó una matriz de riesgos nueva. Revisa el contingente con Hugo."] : []),
    ];
    const cierre = cerrarArmado(integrado, reconstruccion ? { matriz: null, observaciones: [] } : null, observaciones);
    const antes = fotoArmado(integrado.actual);
    const total = calcularPresupuesto(cierre.presupuesto).total;
    const resultado = await solicitud.aplicar(
      {
        tipo: "armado",
        proyectoId: id,
        versionAntes: datos.versionEsperada,
        totalAntes: antes.presupuesto ? calcularPresupuesto(antes.presupuesto).total : null,
        totalDespues: total,
        copias: { antes, despues: { ...fotoArmado(null), ...cierre, estado: "listo", modelo: "Claude", finalizadoEn: new Date().toISOString() } },
      },
      [antes.presupuesto ? "Rehice el presupuesto y el cronograma." : "Armé el presupuesto y el cronograma.", ...criterios].join("\n"),
      { versiones, revision },
    );
    return "guardado" in resultado ? { ...resultado, total, criterios, observaciones: cierre.observaciones } : resultado;
  },
);
