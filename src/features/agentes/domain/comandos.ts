/** Un pedido frecuente que se escribe solo en el campo. El equipo lo completa y lo envía. */
export type ComandoChat = { key: string; name: string; description: string; text: string };

/**
 * Los comandos `/` del chat de un proyecto: lo que más le piden a Hugo. Cada
 * texto es el comienzo del pedido y no una orden oculta: lo que Hugo recibe es
 * lo que se ve en el campo. Cómo se arma cada documento está en
 * `REGLAS_DOCUMENTOS`, no aquí, para que pedirlo escribiendo dé lo mismo.
 */
export const COMANDOS_CHAT: readonly ComandoChat[] = [
  { key: "ficha", name: "/ficha", description: "Resumen de una página para mostrar", text: "Hazme una ficha de una página del proyecto para " },
  { key: "carta", name: "/carta", description: "Carta u oficio con destinatario y firma", text: "Redacta una carta para " },
  { key: "acta", name: "/acta", description: "A partir de tus apuntes de una reunión", text: "Haz el acta de la reunión con estos apuntes:\n" },
  { key: "informe", name: "/informe", description: "Avance, pendientes y próximos pasos", text: "Haz un informe de avance del proyecto para " },
  { key: "cotizacion", name: "/cotización", description: "Términos y cuadro que llena el proveedor", text: "Prepara la solicitud de cotización, con el Excel que llena el proveedor, para " },
  { key: "excel", name: "/excel", description: "Un cuadro con fórmulas", text: "Arma un Excel con " },
  { key: "corregir", name: "/corregir", description: "Cambios al último documento, en lista", text: "Corrige el último documento que generaste:\n1. " },
  { key: "falta", name: "/falta", description: "Qué sigue y a quién le toca", text: "¿Qué le falta al proyecto para avanzar y a quién le toca cada cosa?" },
];
