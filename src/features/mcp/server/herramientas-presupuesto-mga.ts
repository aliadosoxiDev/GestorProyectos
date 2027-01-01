import "server-only";
import { editarModeloMga } from "./editar-modelo-mga";
import { entregarPresupuesto } from "./entregar-presupuesto";
import { corregirPresupuesto } from "./corregir-presupuesto";
import { z } from "zod";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { obtenerAlcancePresupuesto } from "@/features/presupuesto/data/obtener-alcance-presupuesto";
import { obtenerInsumosPresupuesto } from "@/features/presupuesto/data/obtener-insumos-presupuesto";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { textoAlcancePresupuestador } from "@/features/presupuesto/domain/alcance-presupuesto";
import { propuestaClaude } from "./propuesta-claude";
import { propuestaCronogramaSchema } from "@/features/presupuesto/domain/propuesta-cronograma";
import { INSTRUCCIONES, REFERENCIA_PRESUPUESTO, textoIdea, textoProyecto, textoAnterior } from "@/features/presupuesto/server/agente-presupuestador";
import { deProyecto, DESAPARECIO, porTramos } from "./herramienta-mcp";

async function guia(id: string) {
  const [actual, insumos, preferencias, criterios, alcance] = await Promise.all([
    obtenerPresupuesto(id),
    obtenerInsumosPresupuesto(id),
    preferenciasProyecto(id),
    criteriosParaProyecto(id),
    obtenerAlcancePresupuesto(id),
  ]);
  if (!insumos) return DESAPARECIO;
  return {
    version: actual?.version ?? 0,
    estado: actual?.estado,
    requiereRehacer: !!actual?.presupuesto,
    proyecto: textoProyecto(insumos.proyecto),
    idea: textoIdea(insumos.idea),
    preferencias,
    criterios,
    alcance: textoAlcancePresupuestador(alcance),
    anterior: textoAnterior(insumos.anterior),
    cronogramaAnterior: insumos.cronogramaAnterior,
    documentos: insumos.documentos.map((d) => d.nombre),
    referencias: [...REFERENCIA_PRESUPUESTO],
    reglas: INSTRUCCIONES,
    paraClaude:
      "Lee los documentos con leerDocumentoExpediente y las normas aplicables con leerReferencia. Usa leerPresupuesto para conservar los ids anteriores. No envíes totales. En cada referencia escribe el nombre exacto del archivo y, tras |, la frase literal con el número. Deja en null los valores sin respaldo. En el cronograma usa el nombre exacto del componente nuevo como componenteId. Con alcance confirmado usa el nombre en bienDelAlcance y deja cantidad y referenciaCantidad en null para tomar el total. Usa cantidadEstimada false. Copia el precio bruto y usa iva incluido cuando el fragmento lo indique. Para otro documento de transporte usa referenciaFlete y precioIncluyeEntrega false. En gerencia, interventoria, integrantes, logisticos, aiu y encargoFiduciario usa referencias con el nombre de cada campo si los soportes difieren. La referencia común puede ser null. Para dedicacion 1 también sirve una frase literal con tiempo completo. Las reglas piden proponer el rubro contingente, pero aquí solo se guarda con un documento del expediente que traiga el porcentaje: si no lo hay, deja porcentajeContingente en 0 y dile a la persona cuánto sugieres y por qué. En las actividades indica referencia null si propones el plazo como criterio de Claude. Pon referencia solo si la misma frase trae el mes, la semana de inicio y la duración en semanas. Si el documento da la duración sola o en meses, úsala, deja referencia null y cuéntaselo a la persona. No atribuyas supuestos al expediente. El armado se puede deshacer desde el chat de Estructuración mientras siga igual. Solo rehace por pedido explícito.",
    propuesta: z.toJSONSchema(propuestaClaude),
    cronograma: z.toJSONSchema(propuestaCronogramaSchema),
  };
}
export function herramientasPresupuestoMga() {
  return [
    porTramos(
      deProyecto(
        {
          nombre: "leerGuiaPresupuesto",
          titulo: "Leer la guía del presupuesto",
          descripcion: "Reglas de Hugo, ficha, alcance, archivos, versión y campos para entregarPresupuesto.",
        },
        guia,
      ),
    ),
    entregarPresupuesto,
    corregirPresupuesto,
    editarModeloMga,
  ];
}
