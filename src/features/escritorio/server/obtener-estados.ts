import "server-only";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import { certificadosDelProyecto } from "@/features/certificados/domain/catalogo";
import { paqueteEnProceso } from "@/features/certificados/domain/estados";
import { revisarElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { pasosDelProyecto } from "@/features/evaluaciones/domain/pasos";
import { estadoPasoFormatos, formatosArrancando } from "@/features/formatos/domain/estados";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { estadoPasoIdea } from "@/features/ideacion/domain/estados";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { obtenerVistaPresupuesto } from "@/features/presupuesto/data/obtener-vista-presupuesto";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { estadoPasoPresupuesto } from "@/features/presupuesto/domain/paso";
import { CARPETAS, motivoSinEmpezar, type CarpetaEscritorio, type IdCarpeta, type PiezaEscritorio } from "@/features/proyectos/domain/escritorio";
import type { ProyectoDetalle } from "@/features/proyectos/types";
import { listarObservaciones } from "@/features/radicacion/data/listar-observaciones";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { coberturaOxiR } from "@/features/radicacion/domain/cobertura-oxi-r";
import { revisarRadicacion } from "@/features/radicacion/domain/controles";
import {
  estadoCertificados,
  estadoControles,
  estadoDeCarpeta,
  estadoDocumento,
  estadoEconomica,
  estadoElegibilidad,
  estadoModelo,
  estadoObservaciones,
  type EstadoEscritorio,
} from "../domain/estados";
import { listarFormatosPagina, obtenerFormulacionPagina } from "./consultas-pagina";

type Piezas = Record<string, EstadoEscritorio>;

/** Cómo se calcula cada carpeta: el estado de sus piezas, o el suyo si abre directo. Una pieza ausente no aplica al proyecto. */
const ESTADOS: Record<IdCarpeta, (proyecto: ProyectoDetalle) => Promise<EstadoEscritorio | Piezas>> = {
  async idea(proyecto) {
    const [ideacion, aprobada, formatos] = await Promise.all([
      obtenerUltimaIdeacion(proyecto.id),
      obtenerIdeaAprobada(proyecto.id),
      listarFormatosPagina(proyecto.id),
    ]);
    const arrancando = formatosArrancando(ideacion?.estado === "aprobada" ? ideacion : null, formatos);
    return {
      ficha: estadoPasoIdea(ideacion),
      ...(proyecto.modalidad && { elegibilidad: estadoElegibilidad(revisarElegibilidad(proyecto).veredicto) }),
      formatos: estadoPasoFormatos(Boolean(aprobada), formatos, undefined, arrancando),
    };
  },
  async expediente(proyecto) {
    if (proyecto.documentos.length === 0 && proyecto.estado === "ideacion") return { estado: "pendiente", detalle: "Opcional para empezar" };
    const [{ estado, detalle }] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion: proyecto.evaluaciones[0] });
    return { estado, detalle };
  },
  async mga(proyecto) {
    const vista = await obtenerVistaModelo(proyecto.id);
    const analisis = await obtenerAnalisisEconomico(vista);
    const modelo = estadoModelo({
      enIdeacion: proyecto.estado === "ideacion",
      armado: Boolean(vista.fila),
      hayFuentes: vista.hayFuentes,
      desactualizado: vista.desactualizado,
      observacionesAltas: vista.coherencia.filter((o) => o.severidad === "alta").length,
      pendientes: vista.pendientes.length,
    });
    const sinModelo: EstadoEscritorio = { estado: "pendiente", detalle: "Necesita el modelo" };
    const sinAcreditar = vista.fila ? coberturaOxiR(vista.fila.modelo, vista.presupuesto, vista.soportes).sinAcreditar.length : 0;
    return {
      modelo,
      "evaluacion-economica": !analisis || !modeloEditableEn(proyecto.estado)
        ? { estado: "pendiente" as const, detalle: analisis ? "Con el presupuesto" : "Necesita el modelo" }
        : estadoEconomica({
            faltan: analisis.resultado.estado === "incompleta" ? analisis.resultado.faltan.length : 0,
            cuadra: analisis.financiacion.cuadra,
          }),
      ...(proyecto.modalidad === "oxi_reconstruccion" && {
        afectaciones: !vista.fila
          ? sinModelo
          : proyecto.estado === "ideacion"
            ? { estado: "pendiente" as const, detalle: "Se acreditan en Estructuración" }
            : sinAcreditar > 0
            ? { estado: "actual" as const, detalle: sinAcreditar === 1 ? "1 sitio sin acreditar" : `${sinAcreditar} sitios sin acreditar` }
            : { estado: "hecho" as const, detalle: "Sin sitios por acreditar" },
      }),
    };
  },
  async presupuesto(proyecto) {
    const vista = await obtenerVistaPresupuesto(proyecto.id);
    return estadoPasoPresupuesto({ ...vista, fila: conEstadoVigente(vista.fila, new Date()) }, proyecto);
  },
  async certificados(proyecto) {
    const [datos, paquete] = await Promise.all([obtenerProyectoCertificados(proyecto.id), listarCertificados(proyecto.id)]);
    return estadoCertificados({
      sinPaquete: Boolean(datos?.modalidad && certificadosDelProyecto(datos).motivo),
      enProceso: paqueteEnProceso(paquete),
      desactualizado: paquete.desactualizado,
      vigentes: paquete.certificados.filter((c) => !c.descartado),
    });
  },
  async evaluacion(proyecto) {
    const contexto = { estado: proyecto.estado, origen: proyecto.origen };
    const [, requisitos, revision] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion: proyecto.evaluaciones[0], contexto });
    return {
      requisitos: { estado: requisitos.estado, detalle: requisitos.detalle },
      revision: { estado: revision.estado, detalle: revision.detalle },
    };
  },
  async documento(proyecto) {
    return estadoDocumento(await obtenerFormulacionPagina(proyecto.id));
  },
  async radicacion(proyecto) {
    const [insumos, observaciones] = await Promise.all([obtenerInsumosRadicacion(proyecto.id), listarObservaciones(proyecto.id)]);
    return {
      ...(insumos && { controles: estadoControles(proyecto.estado, revisarRadicacion(insumos).bloqueos.length) }),
      ...((observaciones.length > 0 || proyecto.estado === "radicado") && { observaciones: estadoObservaciones(observaciones) }),
    };
  },
};

const esEstado = (e: EstadoEscritorio | Piezas): e is EstadoEscritorio => typeof e.estado === "string";

export type CarpetaConEstado = CarpetaEscritorio & EstadoEscritorio;
export type PiezaConEstado = PiezaEscritorio & EstadoEscritorio;

/** Las piezas de una carpeta que aplican al proyecto, cada una con su estado. */
export async function obtenerPiezas(proyecto: ProyectoDetalle, carpeta: CarpetaEscritorio): Promise<PiezaConEstado[]> {
  const estados = await ESTADOS[carpeta.id](proyecto);
  if (esEstado(estados)) return [];
  return carpeta.piezas.flatMap((p) => (estados[p.id] ? [{ ...p, ...estados[p.id] }] : []));
}

/** Todas las carpetas del escritorio con su estado. Lo que aún no empieza no se consulta. */
export function obtenerCarpetas(proyecto: ProyectoDetalle): Promise<CarpetaConEstado[]> {
  return Promise.all(
    CARPETAS.map(async (carpeta) => {
      if (motivoSinEmpezar(carpeta.id, proyecto.estado)) return { ...carpeta, estado: "pendiente" as const, detalle: "Más adelante" };
      const estados = await ESTADOS[carpeta.id](proyecto);
      return { ...carpeta, ...(esEstado(estados) ? estados : estadoDeCarpeta(Object.values(estados))) };
    }),
  );
}
