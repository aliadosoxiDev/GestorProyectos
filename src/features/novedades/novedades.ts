import type { Publicacion } from "./domain/publicaciones";

/**
 * Lo nuevo de la app, contado para quien la usa. Al entrar, cada persona ve
 * las publicaciones que no ha cerrado, y todas quedan en /novedades.
 *
 * Para publicar, agrega una entrada ARRIBA con el siguiente `numero`. Si la de
 * arriba todavía no se ha desplegado, suma el cambio a esa. Una ya desplegada se
 * puede corregir, pero lo que se le agregue no le avisa a quien ya la cerró.
 *
 * Cómo escribir: qué puede hacer ahora la persona y dónde lo encuentra, sin
 * nombres de código. Lo que no se nota al usar la app no va aquí.
 * Ver docs/producto/novedades.md.
 */
export const NOVEDADES: readonly Publicacion[] = [
  {
    numero: 3,
    fecha: "2026-12-28",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Hugo entrega gráficas en PDF y PNG",
        texto: "Pídele una gráfica en el chat y descárgala, o pídele que la incluya en una ficha o un informe con su explicación debajo.",
      },
      {
        tipo: "nuevo",
        titulo: "Un Excel para que el proveedor cotice",
        texto: "En Certificados, cada solicitud de cotización lista trae un Excel junto al Word, con las celdas por llenar en amarillo y los totales con fórmula.",
      },
      {
        tipo: "nuevo",
        titulo: "Cambios en un solo certificado",
        texto: "Escribe el cambio que necesitas y Hugo rehace ese documento sin preparar otra vez el paquete. También puede redactar solo los que faltan.",
      },
      {
        tipo: "nuevo",
        titulo: "Cambiar el nombre de una idea aprobada",
        texto: "Pídeselo a Hugo mientras el proyecto siga en Ideación. La idea sigue aprobada y el cambio se puede deshacer.",
      },
      {
        tipo: "mejora",
        titulo: "La carpeta MGA sigue los módulos de la MGA Web",
        texto: "Ahora está dividida en Identificación, Preparación, Evaluación y Programación. La carpeta que se llamaba Evaluación pasó a ser Requisitos y revisión.",
      },
      {
        tipo: "mejora",
        titulo: "ID MGA y BPIN por separado",
        texto: "Son dos campos distintos en los datos del proyecto. Los certificados usan el ID MGA.",
      },
      {
        tipo: "mejora",
        titulo: "Hugo no repite los formatos que ya están",
        texto: "Reconoce los que subiste a mano o desde Drive y los muestra aparte. Si quieres, puede llenarlos de todos modos.",
      },
      {
        tipo: "nuevo",
        titulo: "Novedades de la app",
        texto: "Este aviso aparece cuando hay algo nuevo. Para volver a leerlo, abre el menú de tu cuenta y entra a Novedades.",
      },
    ],
  },
  {
    numero: 2,
    fecha: "2026-12-26",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Certificados desde el chat",
        texto: "Hugo propone el paquete de certificados en cualquier etapa, también en Ideación, y lo empieza cuando lo confirmas.",
      },
      {
        tipo: "nuevo",
        titulo: "Aviso en cifras sin confirmar",
        texto: "Si Hugo da una cifra que solo recuerda de otro chat y no la volvió a leer, la respuesta lo avisa.",
      },
      {
        tipo: "arreglo",
        titulo: "Certificados incompletos",
        texto: "Un certificado al que le falta una parte ya no aparece como listo. Hugo lo corrige o avisa que falló.",
      },
    ],
  },
  {
    numero: 1,
    fecha: "2026-12-25",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Drive más claro en el expediente",
        texto: "La tarjeta de la carpeta muestra qué puede leer Hugo, qué falta por leer y qué requiere atención. También puedes dar acceso a la carpeta desde ahí.",
      },
      {
        tipo: "nuevo",
        titulo: "Archivos sueltos de Drive",
        texto: "Puedes elegir archivos sin vincular toda la carpeta. Se copian una sola vez y no se sincronizan.",
      },
      {
        tipo: "nuevo",
        titulo: "Detener a Hugo",
        texto: "El escritorio del proyecto lista lo que Hugo tiene en marcha y cada trabajo se puede detener.",
      },
      {
        tipo: "nuevo",
        titulo: "Fichas, informes y Excel desde el chat",
        texto: "Hugo entrega el documento en la misma respuesta y dice qué supuso para armarlo.",
      },
      {
        tipo: "arreglo",
        titulo: "Documentos repetidos al vincular Drive",
        texto: "Lo que ya habías subido a mano se enlaza con el archivo de Drive en vez de copiarse otra vez.",
      },
    ],
  },
];

/** La más reciente. */
export const ULTIMA_PUBLICACION = NOVEDADES[0].numero;
