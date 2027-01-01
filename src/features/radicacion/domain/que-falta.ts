import type { EstadoIdeacion, EstadoProyecto, PiezaDelAlcance } from "@/db/schema";
import { PIEZAS_DEL_ALCANCE } from "@/features/alcance/domain/atrasados";
import { revisarRadicacion, type ControlRadicacion, type InsumosRadicacion, type QuienResuelve } from "./controles";

/**
 * Lo que le falta al proyecto entero para llegar a radicar, en el orden de las
 * etapas: la idea, el expediente, el presupuesto, los requisitos, el documento
 * técnico y la decisión de declararlo listo. Lo decide el código con lo que ya
 * está guardado. Hugo lo lee con la herramienta `queFalta` para contestar
 * "¿qué nos falta?" y cerrar con el siguiente paso
 * (`docs/planes/2026-12-hugo-conversacional.md`, fase C1).
 */

export type EtapaPendiente = "ideacion" | "estructuracion" | "formulacion" | "radicacion";

const ETAPAS: readonly EtapaPendiente[] = ["ideacion", "estructuracion", "formulacion", "radicacion"];

export const NOMBRE_ETAPA_PENDIENTE: Record<EtapaPendiente, string> = {
  ideacion: "Ideación",
  estructuracion: "Estructuración",
  formulacion: "Formulación",
  radicacion: "Radicación",
};

export type Pendiente = {
  codigo: "alcance_por_confirmar" | "alcance_anterior" | "idea" | "expediente" | ControlRadicacion["codigo"] | "declarar_listo";
  etapa: EtapaPendiente;
  titulo: string;
  /** Qué falta, dicho para el equipo. */
  detalle: string;
  /** Quién lo resuelve y con qué: la herramienta de Hugo y su etapa, o el botón de una persona. */
  resuelve: string;
  /** Quién puede resolver este pendiente (declarado por el control, sin inferirlo del texto). */
  quien: QuienResuelve;
  /** Lo que se le pide a Hugo para resolverlo, o null si no está en sus manos. */
  pedido: string | null;
};

export type InsumosQueFalta = InsumosRadicacion & {
  estado: EstadoProyecto;
  /** La última ideación, o null si nunca se lanzó. */
  idea: { estado: EstadoIdeacion; validacion: { pasa: boolean } | null } | null;
  /** Documentos vigentes del expediente. */
  documentos: number;
  /** Propuestas de alcance sin resolver y lo que se hizo antes del último cambio, en el orden en que se pone al día. */
  alcance: { porConfirmar: number; atrasadas: readonly PiezaDelAlcance[] };
};

export type QueFalta = {
  /** Lo pendiente, en el orden de las etapas. El primero es el siguiente paso. */
  pendientes: Pendiente[];
  /** Cuando no queda nada en manos del gestor: en qué está el proyecto. */
  nota: string | null;
};

/** Estados en que el gestor ya terminó: lo que sigue depende de la ART. */
const TERMINADO: Partial<Record<EstadoProyecto, string>> = {
  listo: "El proyecto está listo para radicar. Lo que sigue es radicarlo ante la ART.",
  radicado: "El proyecto está radicado. Lo que sigue depende de la revisión de la ART.",
  aprobado: "La ART aprobó el proyecto.",
  rechazado: "La ART rechazó el proyecto.",
};

const ETAPA_CONTROL: Record<ControlRadicacion["codigo"], EtapaPendiente> = {
  elegibilidad: "ideacion",
  presupuesto: "estructuracion",
  requisitos: "estructuracion",
  documento_tecnico: "formulacion",
  modelo_mga: "formulacion",
  afectaciones: "estructuracion",
  datos_respaldados: "formulacion",
  evaluacion: "formulacion",
  observaciones: "radicacion",
};

/** El orden en que se presentan los controles: el de las etapas, no el del panel de radicación. */
const ORDEN_CONTROLES: ControlRadicacion["codigo"][] = [
  "elegibilidad",
  "presupuesto",
  "afectaciones",
  "requisitos",
  "documento_tecnico",
  "modelo_mga",
  "datos_respaldados",
  "evaluacion",
  "observaciones",
];

export function queFalta(insumos: InsumosQueFalta): QueFalta {
  const nota = TERMINADO[insumos.estado];
  if (nota) {
    // Radicado y devuelto con observaciones: lo que sigue es responderlas.
    const observaciones = insumos.estado === "radicado" && insumos.observaciones?.length ? revisarRadicacion(insumos).controles.find((c) => c.codigo === "observaciones") : undefined;
    if (observaciones && !observaciones.cumple) {
      return {
        pendientes: [
          {
            codigo: "observaciones",
            etapa: "radicacion",
            titulo: observaciones.titulo,
            detalle: observaciones.detalle,
            resuelve: observaciones.resuelve ?? "",
            quien: observaciones.quien ?? "persona",
            pedido: observaciones.pedido ?? null,
          },
        ],
        nota,
      };
    }
    return { pendientes: [], nota };
  }

  const { controles } = revisarRadicacion(insumos);
  const pendientes: Pendiente[] = [
    ...alcancePorConfirmar(insumos.alcance.porConfirmar),
    // Una idea con el alcance viejo se rehace antes de aprobarla.
    ...(insumos.alcance.atrasadas.includes("idea") ? [...alcanceAnterior(insumos.alcance.atrasadas), ...pendienteIdea(insumos.idea)] : [...pendienteIdea(insumos.idea), ...alcanceAnterior(insumos.alcance.atrasadas)]),
    ...(insumos.documentos === 0
      ? [
          {
            codigo: "expediente" as const,
            etapa: "estructuracion" as const,
            titulo: "Expediente con soportes",
            detalle: "El expediente no tiene documentos.",
            resuelve: "El equipo sube los soportes al expediente.",
            quien: "persona" as const,
            pedido: "¿Qué documentos debo subir al expediente para esta modalidad, opción y fase?",
          },
        ]
      : []),
    ...ORDEN_CONTROLES.flatMap((codigo) => {
      const c = controles.find((x) => x.codigo === codigo);
      // Un aviso no es un paso pendiente: no impide declararlo listo.
      if (!c || c.cumple || c.aviso) return [];
      // Un control que se resuelve más adelante (un certificado que se pide al final) va en esa etapa.
      const etapa = c.desde && ETAPAS.indexOf(c.desde) > ETAPAS.indexOf(ETAPA_CONTROL[codigo]) ? c.desde : ETAPA_CONTROL[codigo];
      return [{ codigo, etapa, titulo: c.titulo, detalle: c.detalle, resuelve: c.resuelve ?? "", quien: c.quien ?? "persona", pedido: c.pedido ?? null }];
    }),
  ];

  if (pendientes.length === 0) {
    pendientes.push({
      codigo: "declarar_listo",
      etapa: "radicacion",
      titulo: "Declarar el proyecto listo para radicar",
      detalle: "Pasa todos los controles de radicación. Falta que una persona lo declare listo.",
      resuelve: "Una persona, con Declarar listo para radicar en los controles de radicación de Formulación.",
      quien: "persona",
      pedido: null,
    });
  }
  return { pendientes, nota: null };
}

function alcancePorConfirmar(cuantos: number): Pendiente[] {
  if (cuantos === 0) return [];
  return [
    {
      codigo: "alcance_por_confirmar",
      etapa: "ideacion",
      titulo: "Alcance por confirmar",
      detalle: cuantos === 1 ? "Hay un cambio de alcance sin confirmar. Lo demás sale de él." : `Hay ${cuantos} cambios de alcance sin confirmar. Lo demás sale de ellos.`,
      resuelve: "Una persona, que lo confirma o lo descarta en la carpeta Alcance.",
      quien: "persona",
      pedido: null,
    },
  ];
}

const ETAPA_PIEZA: Record<PiezaDelAlcance, EtapaPendiente> = {
  idea: "ideacion",
  presupuesto: "estructuracion",
  evaluacion: "estructuracion",
  mga: "formulacion",
  formatos: "formulacion",
  documento: "formulacion",
};

/** Lo hecho con el alcance anterior trae cifras viejas aunque pase sus controles. */
function alcanceAnterior(atrasadas: readonly PiezaDelAlcance[]): Pendiente[] {
  if (atrasadas.length === 0) return [];
  const nombres = atrasadas.map((p) => PIEZAS_DEL_ALCANCE[p].nombre).join(", ");
  return [
    {
      codigo: "alcance_anterior",
      etapa: ETAPA_PIEZA[atrasadas[0]],
      titulo: "Poner al día con el alcance vigente",
      detalle: `Se hizo antes del último cambio de alcance y puede traer sedes o cantidades viejas: ${nombres}.${atrasadas.includes("evaluacion") ? " Lo que la evaluación da por faltante puede ser de sedes que ya salieron." : ""}`,
      resuelve: `Una persona, con el botón del aviso de cada página${atrasadas.length > 1 ? " y en ese orden" : ""}, o con Ya lo revisé si sus cifras no cambian.`,
      quien: "persona",
      pedido: null,
    },
  ];
}

function pendienteIdea(idea: InsumosQueFalta["idea"]): Pendiente[] {
  const base = { codigo: "idea" as const, etapa: "ideacion" as const, titulo: "Idea aprobada" };
  if (!idea) {
    return [
      {
        ...base,
        detalle: "Hugo no ha propuesto la idea del proyecto.",
        resuelve: "Hugo en Ideación, cuando el equipo le pide la idea en el chat.",
        quien: "claude_o_hugo",
        pedido: "Arma la idea del proyecto con lo que hay en el expediente.",
      },
    ];
  }
  switch (idea.estado) {
    case "aprobada":
      return [];
    case "esperando_respuestas":
      return [{ ...base, detalle: "Hugo hizo preguntas sobre la idea y espera las respuestas.", resuelve: "El equipo contesta las preguntas en el chat de Ideación.", quien: "persona", pedido: null }];
    case "pendiente":
    case "investigando":
    case "ideando":
    case "validando":
      return [{ ...base, detalle: "Hugo está armando la idea.", resuelve: "Esperar a que termine.", quien: "esperar", pedido: null }];
    case "fallida":
      return [{ ...base, detalle: "La última ideación falló.", resuelve: "Hugo en Ideación, volviendo a lanzar la idea.", quien: "claude_o_hugo", pedido: "Vuelve a armar la idea del proyecto." }];
    case "rechazada":
      return [{ ...base, detalle: "Se pidieron ajustes a la idea.", resuelve: "Hugo en Ideación, rehaciendo la idea con los ajustes.", quien: "claude_o_hugo", pedido: "Rehaz la idea con los ajustes que pedimos." }];
    case "esperando_revision":
      return idea.validacion && !idea.validacion.pasa
        ? [
            {
              ...base,
              detalle: "El validador dejó observaciones graves en la idea.",
              resuelve: "Hugo en Ideación, con editarFicha y luego validarFicha.",
              quien: "claude_o_hugo",
              pedido: "Resuelve en la ficha las observaciones graves del validador y vuelve a validarla.",
            },
          ]
        : [{ ...base, detalle: "Falta que una persona apruebe la idea.", resuelve: "Una persona, con Aprobar en el chat de Ideación.", quien: "persona", pedido: null }];
  }
}
