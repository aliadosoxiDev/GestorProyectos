import type { Dato, ModeloMga, Respaldo } from "@/db/schema/modelos-mga";
import type { ObservacionModelo } from "./domain/coherencia";
import { valorTexto, type ValorMagnitud } from "./domain/operaciones";

/**
 * El modelo MGA como lo lee Hugo: cada elemento con su id entre corchetes para
 * que lo pueda cambiar, cada cifra con su respaldo y, al final, lo que dicen
 * las comprobaciones de coherencia.
 */
export function textoModelo(modelo: ModeloMga | null, observaciones: readonly ObservacionModelo[]): string {
  const cabecera = "=== MODELO MGA ===";
  if (!modelo) return `${cabecera}\nEl proyecto todavía no tiene modelo MGA. Se arma solo al aprobar la idea, o una persona lo arma desde la sección Modelo MGA.`;
  const { identificacion: ident, sitios, preparacion } = modelo;
  const lineas: string[] = [cabecera];

  lineas.push(`Problema central: ${ident.problema.enunciado || "(sin enunciar)"}`);
  lineas.push(`Magnitud del problema: ${dato(ident.problema.magnitud)}`);
  lineas.push("Causas:", ...arbol(ident.causas));
  lineas.push("Efectos:", ...arbol(ident.efectos));
  lineas.push(`Población: ${ident.poblacion.descripcion || "(sin describir)"}`);
  lineas.push(`- Afectada: ${dato(ident.poblacion.afectada)}`, `- Objetivo: ${dato(ident.poblacion.objetivo)}`);
  lineas.push(`Objetivo general: ${ident.objetivoGeneral || "(sin objetivo general)"}`);
  lineas.push("Objetivos específicos:");
  if (ident.objetivosEspecificos.length === 0) lineas.push("- (ninguno)");
  for (const o of ident.objetivosEspecificos) {
    lineas.push(`- [${o.id}] ${o.texto}. Atiende: ${o.causaIds.length > 0 ? o.causaIds.map((c) => `[${c}]`).join(", ") : "ninguna causa"}`);
  }
  lineas.push("Alineación:");
  if (ident.alineacion.length === 0) lineas.push("- (ninguna)");
  for (const a of ident.alineacion) lineas.push(`- [${a.id}] ${a.instrumento}: ${a.programa}${a.meta ? `. Meta: ${a.meta}` : ""}`);

  lineas.push("Sitios de intervención:");
  if (sitios.length === 0) lineas.push("- (ninguno)");
  for (const s of sitios) {
    lineas.push(`- [${s.id}] ${s.nombre} (${s.municipio}${s.codigoOficial ? `, código ${s.codigoOficial}` : ""}). Beneficiarios: ${dato(s.beneficiarios)}`);
  }

  lineas.push("Cadena de valor:");
  if (preparacion.productos.length === 0) lineas.push("- (sin productos)");
  for (const p of preparacion.productos) {
    lineas.push(
      `- Producto [${p.id}] ${p.nombre}. Objetivo: ${p.objetivoId ? `[${p.objetivoId}]` : "ninguno"}. Código DNP: ${p.codigoDnp ?? "sin código"}. Unidad: ${p.unidad ?? "sin unidad"}. Sitios: ${
        p.sitioIds.length > 0 ? p.sitioIds.map((s) => `[${s}]`).join(", ") : "ninguno"
      }. Componente del presupuesto: ${p.componenteId ?? "ninguno"}.`,
    );
    for (const i of p.indicadores) {
      lineas.push(`  - Indicador [${i.id}] ${i.nombre}. Código DNP: ${i.codigoDnp ?? "sin código"}. Unidad: ${i.unidad ?? "sin unidad"}. Meta: ${dato(i.meta)}`);
    }
    for (const a of p.actividades) lineas.push(`  - Actividad [${a.id}] ${a.nombre} (${a.etapa})`);
  }

  lineas.push(
    observaciones.length === 0
      ? "Coherencia: sin observaciones."
      : ["Coherencia (la comprueba el código):", ...observaciones.map((o) => `- [${o.severidad}] ${o.detalle} ${o.sugerencia}`)].join("\n"),
  );
  return lineas.join("\n");
}

function arbol(nodos: ModeloMga["identificacion"]["causas"]): string[] {
  const directos = nodos.filter((n) => n.padreId === null);
  if (directos.length === 0) return ["- (ninguno)"];
  return directos.flatMap((d) => [`- [${d.id}] ${d.texto}`, ...nodos.filter((n) => n.padreId === d.id).map((h) => `  - [${h.id}] ${h.texto}`)]);
}

function dato(d: Dato<number> | Dato<ValorMagnitud>): string {
  return `${d.valor === null ? "falta" : valorTexto(d.valor)} (${respaldo(d.respaldo)})`;
}

function respaldo(r: Respaldo): string {
  const cita = (c: { documento: string; pagina: number | null }) => `${c.documento}${c.pagina ? `, pág. ${c.pagina}` : ""}`;
  switch (r.tipo) {
    case "con_fuente":
      return `con fuente: ${cita(r.cita)}`;
    case "confirmado":
      return r.cita ? `confirmado por el equipo con ${cita(r.cita)}` : "confirmado por el equipo";
    case "sin_respaldo":
      return r.nota ? `sin respaldo, nota: ${r.nota}` : "sin respaldo";
  }
}
