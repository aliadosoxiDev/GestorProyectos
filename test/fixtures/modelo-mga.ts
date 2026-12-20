import type { Presupuesto } from "@/db/schema";
import type { Dato, ModeloMga } from "@/db/schema/modelos-mga";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";

const confirmado = <T>(valor: T): Dato<T> => ({ valor, respaldo: { tipo: "confirmado", por: "u1", cita: null }, actualizadoPor: "u1", actualizadoEn: "2026-12-18T12:00:00.000Z" });

/**
 * Un modelo MGA coherente y con todas sus cifras confirmadas, en Mistrató: no
 * tiene observaciones graves y pasa los controles de radicación del modelo.
 */
export function modeloCoherente(): ModeloMga {
  return {
    identificacion: {
      alineacion: [],
      problema: { enunciado: "Mobiliario escolar deteriorado", magnitud: confirmado({ cantidad: 40, unidad: "pupitres", anio: 2026 }) },
      causas: [{ id: "causa", texto: "Sin reposición desde 2010", padreId: null }],
      efectos: [{ id: "efecto", texto: "Deserción", padreId: null }],
      participantes: [],
      poblacion: { descripcion: "Estudiantes", afectada: confirmado(120), objetivo: confirmado(100), caracteristicas: [] },
      objetivoGeneral: "Ambientes escolares adecuados",
      objetivosEspecificos: [{ id: "objetivo", texto: "Renovar el mobiliario", causaIds: ["causa"] }],
    },
    sitios: [{ id: "sitio", nombre: "IE Mistrató", codigoOficial: null, municipio: "Mistrató", coordenadas: null, beneficiarios: confirmado(100) }],
    preparacion: {
      productos: [
        {
          id: "producto",
          objetivoId: "objetivo",
          codigoDnp: null,
          nombre: "Sedes dotadas",
          unidad: "Número",
          sitioIds: ["sitio"],
          componenteId: "c1",
          indicadores: [{ id: "indicador", codigoDnp: null, nombre: "Sedes dotadas", unidad: "Número", meta: confirmado(1) }],
          actividades: [{ id: "actividad", nombre: "Entrega", etapa: "inversion", cronogramaId: "a1" }],
        },
      ],
      necesidades: [{ id: "necesidad", bien: "Pupitres", unidad: "pupitres", serie: [{ anio: 2026, oferta: confirmado(60), demanda: confirmado(100) }] }],
      alternativas: [{ id: "alternativa", nombre: "Dotación nueva", descripcion: "Comprar pupitres nuevos", seleccionada: true, costoInversion: confirmado(0), motivo: "Menor costo" }],
      riesgos: [
        {
          id: "riesgo",
          nivel: "proposito",
          refId: null,
          tipo: "calendario",
          descripcion: "Retraso en la entrega",
          probabilidad: 2,
          impacto: 3,
          efectos: "Las clases empiezan sin pupitres",
          mitigacion: "Entregas por sede",
        },
      ],
      operacion: { responsable: "Secretaría de Educación", descripcion: "Mantenimiento anual del mobiliario", costoAnual: confirmado(2000000) },
      beneficios: [],
    },
    evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
    programacion: { metasPorVigencia: [], fuentes: [], focalizacion: [] },
  };
}

/** El modelo con una fuente de obras por impuestos que aporta el total del presupuesto: pasa el control de financiación. */
export function financiado(modelo: ModeloMga, presupuesto: Presupuesto): ModeloMga {
  return {
    ...modelo,
    programacion: {
      ...modelo.programacion,
      fuentes: [{ id: "fuente", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027, valor: confirmado(calcularPresupuesto(presupuesto).total) }],
    },
  };
}
