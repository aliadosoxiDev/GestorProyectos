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
      participantes: [
        { id: "comunidad", actor: "Otro", entidad: "Comunidad educativa", posicion: "beneficiario", interes: "Estudiar en aulas dotadas", contribucion: "Cuidar el mobiliario" },
        { id: "alcaldia", actor: "Municipal", entidad: "Alcaldía de Mistrató", posicion: "cooperante", interes: "Mejorar las aulas", contribucion: "Recibir y mantener" },
        { id: "ministerio", actor: "Nacional", entidad: "Ministerio de Educación Nacional", posicion: "cooperante", interes: "Cobertura", contribucion: "Concepto técnico" },
        { id: "art", actor: "Nacional", entidad: "Agencia de Renovación del Territorio", posicion: "cooperante", interes: "Inversión en ZOMAC", contribucion: "Revisar el proyecto" },
        { id: "dnp", actor: "Nacional", entidad: "Departamento Nacional de Planeación", posicion: "cooperante", interes: "Inversión viable", contribucion: "Control posterior" },
      ],
      poblacion: { descripcion: "Estudiantes", afectada: confirmado(120), objetivo: confirmado(100), caracteristicas: [{ id: "femenino", categoria: "Femenino", valor: confirmado(52) }] },
      objetivoGeneral: "Ambientes escolares adecuados",
      indicadoresObjetivo: [
        { id: "mide-objetivo", codigoDnp: null, nombre: "Estudiantes con puesto adecuado", unidad: "Porcentaje", meta: confirmado(100), verificacion: "Certificación de la Secretaría de Educación" },
      ],
      objetivosEspecificos: [{ id: "objetivo", texto: "Renovar el mobiliario", causaIds: ["causa"] }],
    },
    sitios: [{ id: "sitio", nombre: "IE Mistrató", codigoOficial: null, municipio: "Mistrató", coordenadas: [5.297, -75.883], beneficiarios: confirmado(100) }],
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
          supuesto: "El proveedor entrega en las fechas pactadas",
        },
        {
          id: "riesgo-producto",
          nivel: "componente",
          refId: "producto",
          tipo: "costos",
          descripcion: "Alza del precio de la madera",
          probabilidad: 3,
          impacto: 2,
          efectos: "Se dotan menos sedes",
          mitigacion: "Precios fijos en el contrato",
          supuesto: "Los precios se mantienen en lo presupuestado",
        },
        {
          id: "riesgo-actividad",
          nivel: "actividad",
          refId: "actividad",
          tipo: "operacional",
          descripcion: "Vía cerrada",
          probabilidad: 2,
          impacto: 2,
          efectos: "La entrega se aplaza",
          mitigacion: "Entregar en temporada seca",
          supuesto: "La vía está abierta",
        },
      ],
      operacion: { responsable: "Secretaría de Educación", descripcion: "Mantenimiento anual del mobiliario", costoAnual: confirmado(2000000) },
      beneficios: [],
      analisisTecnico: "Pupitres unipersonales con la norma técnica del Ministerio de Educación",
      factoresLocalizacion: ["poblacion", "transporte"],
    },
    evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
    programacion: {
      metasPorVigencia: [],
      fuentes: [],
      focalizacion: [],
      indicadoresGestion: [
        { id: "gestion", codigoDnp: "9900G054", nombre: "Informes de interventoría realizados", unidad: "Número", meta: confirmado(8), verificacion: "Informes de interventoría" },
      ],
    },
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
