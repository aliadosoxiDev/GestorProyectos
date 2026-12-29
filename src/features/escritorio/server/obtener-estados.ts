import "server-only";
import { contarCambiosPendientes } from "@/features/alcance/data/contar-cambios-pendientes";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { PIEZAS_DEL_ALCANCE } from "@/features/alcance/domain/atrasados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import { certificadosDelProyecto } from "@/features/certificados/domain/catalogo";
import { paqueteEnProceso } from "@/features/certificados/domain/estados";
import { revisarElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { pasosDelProyecto } from "@/features/evaluaciones/domain/pasos";
import { estadoPasoFormatos } from "@/features/formatos/domain/estados";
import { estadoPasoIdea } from "@/features/ideacion/domain/estados";
import { faltasDeArboles } from "@/features/mga/domain/arboles";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { municipiosSustentados } from "@/features/mga/domain/evidencia";
import { vistaDelModulo } from "@/features/mga/domain/modulos";
import { municipiosConSoporte } from "@/features/mga/server/municipios-con-soporte";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { estadoPasoPresupuesto } from "@/features/presupuesto/domain/paso";
import { CARPETAS, motivoSinEmpezar, type CarpetaEscritorio, type IdCarpeta, type PiezaEscritorio } from "@/features/proyectos/domain/escritorio";
import type { ProyectoDetalle } from "@/features/proyectos/types";
import { listarObservaciones } from "@/features/radicacion/data/listar-observaciones";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { coberturaOxiR } from "@/features/radicacion/domain/cobertura-oxi-r";
import { revisarRadicacion } from "@/features/radicacion/domain/controles";
import {
  conAlcanceNuevo,
  estadoAlcance,
  estadoArboles,
  estadoCertificados,
  estadoControles,
  estadoDeCarpeta,
  estadoDocumento,
  estadoEvaluacion,
  estadoElegibilidad,
  estadoModelo,
  estadoObservaciones,
  estadoProgramacion,
  type EstadoEscritorio,
} from "../domain/estados";
import { obtenerAtrasadosPagina, obtenerCertificadosPagina, obtenerFormatosPagina, obtenerFormulacionPagina, obtenerIdeacionPagina, obtenerPresupuestoPagina } from "./consultas-pagina";

type Piezas = Record<string, EstadoEscritorio>;

/** Cómo se calcula cada carpeta: el estado de sus piezas, o el suyo si abre directo. Una pieza ausente no aplica al proyecto. */
const ESTADOS: Record<IdCarpeta, (proyecto: ProyectoDetalle) => Promise<EstadoEscritorio | Piezas>> = {
  async idea(proyecto) {
    const [ideacion, formatos, municipios] = await Promise.all([obtenerIdeacionPagina(proyecto.id), obtenerFormatosPagina(proyecto), municipiosConSoporte(proyecto)]);
    return {
      ficha: estadoPasoIdea(ideacion),
      ...(proyecto.modalidad && { elegibilidad: estadoElegibilidad(revisarElegibilidad({ ...proyecto, municipiosSustentados: municipios }).veredicto) }),
      formatos: estadoPasoFormatos(formatos.ideaAprobada, formatos.formatos, undefined, formatos.arrancando, formatos.porLlenar),
    };
  },
  async alcance(proyecto) {
    const [alcance, pendientes, atrasados] = await Promise.all([obtenerAlcance(proyecto.id), contarCambiosPendientes(proyecto.id), obtenerAtrasadosPagina(proyecto.id)]);
    return estadoAlcance({ pendientes, activos: alcance?.activos.length ?? 0, atrasados: atrasados.length });
  },
  async expediente(proyecto) {
    if (proyecto.documentos.length === 0 && proyecto.estado === "ideacion") return { estado: "pendiente", detalle: "Opcional para empezar" };
    const [{ estado, detalle }] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion: proyecto.evaluaciones[0] });
    return { estado, detalle };
  },
  async mga(proyecto) {
    const vista = await obtenerVistaModelo(proyecto.id);
    const analisis = await obtenerAnalisisEconomico(vista);
    const deModulo = (modulo: "identificacion" | "preparacion") => {
      const { coherencia, pendientes } = vistaDelModulo(vista, modulo);
      return estadoModelo({
        enIdeacion: proyecto.estado === "ideacion",
        armado: Boolean(vista.fila),
        hayFuentes: vista.hayFuentes,
        desactualizado: vista.desactualizado,
        observacionesAltas: coherencia.filter((o) => o.severidad === "alta").length,
        pendientes: pendientes.length,
      });
    };
    const economica = (estado: (a: NonNullable<typeof analisis>) => EstadoEscritorio): EstadoEscritorio =>
      !analisis || !modeloEditableEn(proyecto.estado) ? { estado: "pendiente", detalle: analisis ? "Con el presupuesto" : "Necesita el modelo" } : estado(analisis);
    const sinModelo: EstadoEscritorio = { estado: "pendiente", detalle: "Necesita el modelo" };
    const sinAcreditar = vista.fila ? coberturaOxiR(vista.fila.modelo, vista.presupuesto, vista.soportes).sinAcreditar.length : 0;
    const sinSoporte = !vista.fila || vista.municipios.length === 0 || municipiosSustentados(vista.fila.modelo, vista.soportes, vista.municipios).length < vista.municipios.length;
    return {
      identificacion: deModulo("identificacion"),
      preparacion: deModulo("preparacion"),
      evaluacion: economica((a) => estadoEvaluacion(a.resultado.estado === "incompleta" ? a.resultado.faltan.length : 0)),
      programacion: economica((a) => estadoProgramacion({ cuadra: a.financiacion.cuadra, pendientes: vistaDelModulo(vista, "programacion").pendientes.length })),
      ...(proyecto.modalidad === "oxi_reconstruccion" && {
        afectaciones: !vista.fila
          ? sinModelo
          : proyecto.estado === "ideacion"
            ? { estado: "pendiente" as const, detalle: "Se acreditan en Estructuración" }
            : sinAcreditar > 0
            ? { estado: "actual" as const, detalle: sinAcreditar === 1 ? "1 sitio sin acreditar" : `${sinAcreditar} sitios sin acreditar` }
            : sinSoporte
            ? { estado: "actual" as const, detalle: "Falta el soporte de los municipios" }
            : { estado: "hecho" as const, detalle: "Sin sitios por acreditar" },
      }),
      // Va de última para que, a igual estado, la carpeta diga lo de los módulos.
      arboles: estadoArboles({
        enIdeacion: proyecto.estado === "ideacion",
        armado: Boolean(vista.fila),
        hayFuentes: vista.hayFuentes,
        desactualizado: vista.desactualizado,
        incompletos: vista.fila ? faltasDeArboles(vista.fila.modelo).length > 0 : false,
      }),
    };
  },
  async presupuesto(proyecto) {
    const vista = await obtenerPresupuestoPagina(proyecto.id);
    return estadoPasoPresupuesto({ ...vista, fila: conEstadoVigente(vista.fila, new Date()) }, proyecto);
  },
  async certificados(proyecto) {
    const [datos, paquete] = await Promise.all([obtenerProyectoCertificados(proyecto.id), obtenerCertificadosPagina(proyecto.id)]);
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

/** El estado de una carpeta, con la alerta en lo que se hizo con el alcance anterior. */
async function estadosDe(proyecto: ProyectoDetalle, id: IdCarpeta): Promise<EstadoEscritorio | Piezas> {
  const [estados, atrasados] = await Promise.all([ESTADOS[id](proyecto), obtenerAtrasadosPagina(proyecto.id)]);
  const atrasada = (pieza?: string) => atrasados.some((a) => PIEZAS_DEL_ALCANCE[a.pieza].carpeta === id && PIEZAS_DEL_ALCANCE[a.pieza].pieza === pieza);
  if (esEstado(estados)) return conAlcanceNuevo(estados, atrasada());
  return Object.fromEntries(Object.entries(estados).map(([pieza, e]) => [pieza, conAlcanceNuevo(e, atrasada(pieza))]));
}

export type CarpetaConEstado = CarpetaEscritorio & EstadoEscritorio;
export type PiezaConEstado = PiezaEscritorio & EstadoEscritorio;

/** Las piezas de una carpeta que aplican al proyecto, cada una con su estado. */
export async function obtenerPiezas(proyecto: ProyectoDetalle, carpeta: CarpetaEscritorio): Promise<PiezaConEstado[]> {
  const estados = await estadosDe(proyecto, carpeta.id);
  if (esEstado(estados)) return [];
  return carpeta.piezas.flatMap((p) => (estados[p.id] ? [{ ...p, ...estados[p.id] }] : []));
}

/** Todas las carpetas del escritorio con su estado. Lo que aún no empieza no se consulta. */
export function obtenerCarpetas(proyecto: ProyectoDetalle): Promise<CarpetaConEstado[]> {
  return Promise.all(
    CARPETAS.map(async (carpeta) => {
      if (motivoSinEmpezar(carpeta.id, proyecto.estado)) return { ...carpeta, estado: "pendiente" as const, detalle: "Más adelante" };
      const estados = await estadosDe(proyecto, carpeta.id);
      return { ...carpeta, ...(esEstado(estados) ? estados : estadoDeCarpeta(Object.values(estados), carpeta.piezas.map((p) => estados[p.id]).find(Boolean))) };
    }),
  );
}
