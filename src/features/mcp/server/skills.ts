import "server-only";
import { memorySkillFiles, type SkillCatalog, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";

/**
 * Los recorridos largos, paso a paso, que Claude carga solo cuando los
 * necesita. En las instrucciones del conector ya no caben.
 *
 * Solo dicen en qué orden se trabaja. Los datos van en las herramientas
 * `leerGuia...` y los controles en el código: Claude puede no cargar una skill,
 * y hay chats que no las reciben. Ninguna regla puede vivir solo aquí.
 *
 * Van en el código y no en archivos `.md` para que el despliegue no los pierda.
 */
export const SKILLS: Record<string, { descripcion: string; cuerpo: string }> = {
  "revisar-trabajo-de-hugo": {
    descripcion:
      "Revisa con ojos nuevos la evaluación de requisitos, el documento técnico o la idea que hizo Hugo en un proyecto de Aliados Oxi, y corrige lo que la persona apruebe. Úsala cuando pidan una segunda opinión, revisar, comprobar o corregir algo que hizo Hugo.",
    cuerpo: `# Revisar lo que hizo Hugo

El valor de esta revisión es que no parte de la opinión de Hugo. Primero lees los documentos y solo al final comparas.

## Antes de empezar

1. Confirma qué proyecto es y qué pieza: la evaluación, el documento técnico o la idea. Si no lo dijeron, pregunta.
2. Distingue entre revisar y corregir. Pedir una revisión no autoriza a cambiar nada.
3. Lee leerGuiaRevision con esa pieza. Si dice que no hay nada para revisar, cuéntaselo a la persona y para.
4. No abras todavía leerEvaluacion ni el dictamen de Hugo. Te harían repetir lo que él ya dijo.

## La evaluación

1. Toma los requisitos que trae la guía, o el que nombró la persona.
2. Busca cada uno con buscarEnExpediente, también con otras palabras, y abre el documento original con leerDocumentoExpediente. Un archivo con el nombre correcto no prueba lo que contiene.
3. Entrega tu lectura con corregirRequisito. La primera vez solo compara y no guarda.
4. Muéstrale a la persona en qué difieres de Hugo, con el documento y la página.
5. Guarda con el comprobante solo los requisitos que ella pida cambiar.

## El documento técnico o la idea

1. Lee la pieza completa. Si la respuesta avisa que falta texto, sigue hasta el final.
2. Compárala con leerAlcance, con leerPresupuesto y con los documentos originales. Suma y cruza con calcularTablasExpediente y cruzarTablasExpediente.
3. Responde los seis puntos de la guía. Si no pudiste revisar uno, dilo. Si algo está bien, no inventes un hallazgo.
4. Entrega con entregarRevision. Queda como una opinión en el chat del proyecto y no cambia la pieza.
5. La respuesta trae el dictamen de Hugo. Dile a la persona en qué coinciden y en qué no.
6. Si pide corregir el documento técnico, lee el capítulo con leerDocumentoTecnico y cámbialo con editarCapitulo. Si pide corregir la idea de Hugo, pregunta si la rehace él con idear o la escribes tú con leerGuiaIdea y entregarIdea.

## Al terminar

Cuenta primero lo que puede cambiar una cifra, un plazo o un requisito. Después, lo que no pudiste revisar y lo que le toca decidir al equipo. No reabras lo que el equipo ya decidió.
`,
  },
  "redactar-certificados": {
    descripcion:
      "Prepara y redacta el paquete de certificados de la entidad y las solicitudes de cotización de un proyecto de Aliados Oxi, desde la propuesta hasta el último Word. Úsala cuando pidan hacer, redactar, continuar o corregir los certificados de un proyecto.",
    cuerpo: `# Redactar el paquete de certificados

Son tres momentos: Hugo propone la lista, una persona la confirma y tú redactas. No te saltes el segundo.

## 1. Ver en qué va

Lee leerCertificados y sigue desde donde esté:

- Sin propuesta: paso 2.
- Hugo está trabajando: dilo y no consultes sin parar.
- Propuesta sin confirmar: paso 3.
- Desactualizada: cuéntale a la persona qué cambió y pregunta si se prepara otra vez. Mientras tanto no redactes.
- Confirmada para redactar en Claude: paso 4, solo con los documentos que falten.
- Confirmada para que redacte Hugo: no redactes encima. Pregunta a la persona.

## 2. Pedir la propuesta

1. Lee leerAlcance. Todas las cifras del paquete salen de las sedes o los activos que cubre el proyecto.
2. Si el expediente trae más sedes de las que cubre el proyecto y el equipo no lo ha decidido, pregunta antes. Con las sedes equivocadas hay que repetir el paquete completo.
3. Pide la propuesta con prepararCertificados. En las indicaciones va solo lo que dijo la persona.
4. Avísale que tarda unos minutos.

## 3. Confirmar la lista

La confirma una persona, nunca tú. Pídele que abra la carpeta Certificados, revise qué documentos van, los datos comunes y las sedes, y pulse **Redactar en Claude**. Espera a que te diga que ya lo hizo.

## 4. Redactar uno por uno

Repite esto con cada documento, sin empezar otro hasta que el anterior quede guardado:

1. Lee completa su leerGuiaCertificado. No reutilices la guía de otro documento.
2. Si lleva tablas, pruébalas con armarTabla y usa en el texto las cifras que devuelve. Mira antes el libro con verHojasExcel si la tabla no sale del anexo.
3. Entrega con entregarCertificado.
4. Si devuelve errores, corrige y entrega el documento completo. Si queda un aviso que el expediente no resuelve, muéstraselo a la persona antes de aceptarlo.
5. Si dice que cambió desde que leíste la guía, vuelve a leerla.

No reemplaces un documento que ya tiene Word sin un pedido claro. Si son muchos, cuenta el avance cada cierto número y no pegues los textos en la conversación.

## Al terminar

Vuelve a leer leerCertificados. Cuenta cuántos documentos quedaron guardados, cuáles faltan, qué pendientes dejaron y qué impide enviarlos. Di que falta que el equipo los revise y que la entidad los firme.
`,
  },
  "llevar-proyecto-a-radicacion": {
    descripcion:
      "Acompaña un proyecto de Aliados Oxi de la idea a la radicación: qué falta, qué sigue, quién lo hace y dónde se aprueba. Úsala cuando pidan avanzar, continuar o terminar un proyecto, empezar uno nuevo, o pregunten cómo dejarlo listo para radicar. No hace falta para un dato suelto.",
    cuerpo: `# Llevar un proyecto de la idea a la radicación

El orden lo da queFalta, no esta lista ni tu memoria. Todos los proyectos pasan por todas las etapas, y los que ya traen documentos avanzan más rápido.

## Empezar

- Si el proyecto existe, búscalo por su nombre o código. Si la referencia es ambigua, pregunta.
- Si es nuevo, usa crearProyecto y comparte el enlace para subir los documentos.
- Si acaban de subir algo a Drive, usa revisarDrive antes de decir que no está.

## El ciclo

1. Lee queFalta y mira el siguiente paso: qué es y quién lo hace.
2. Según quién lo hace:
   - **Una persona en la app**: dile qué tiene que hacer, pásale el enlace y para ahí.
   - **Esperar**: Hugo está trabajando. Dilo y no consultes sin parar.
   - **Hugo**: ofrécele a la persona pedírselo.
   - **Claude o Hugo**: pregunta quién lo hace, si no lo ha dicho. Hugo es la vía principal.
3. Haz solo el paso que pidieron. Que queFalta lo muestre no es un permiso para hacerlo.
4. Cuando termine, vuelve a leer queFalta y cuenta qué cambió.

## Con qué se hace cada paso

| Paso | Con Hugo | Contigo |
|---|---|---|
| Idea | idear | leerGuiaIdea y entregarIdea |
| Presupuesto y cronograma | pedirAHugo | leerGuiaPresupuesto y entregarPresupuesto |
| Evaluación de requisitos | pedirAHugo | corregirRequisito, solo para corregir |
| Documento técnico | pedirAHugo | editarCapitulo, solo para corregir |
| Formatos | pedirAHugo | No se hace aquí |
| Modelo MGA | En la app | editarModeloMga |
| Certificados | prepararCertificados | leerGuiaCertificado y entregarCertificado |

## Lo que cambia el resto

- Si cambian las sedes, los municipios o las cantidades, empieza por el alcance: leerAlcance y proponerCambioAlcance. Lo confirma una persona. Después hay que poner al día lo que se hizo con el alcance anterior.
- Si Hugo dejó preguntas sobre la idea, muéstraselas a la persona y manda lo que ella conteste con responderPreguntasIdea.

## Lo que nunca haces tú

Aprobar la idea, la evaluación o el documento técnico, confirmar el alcance o la lista de certificados y declarar el proyecto listo para radicar. Eso lo hace una persona.

Que no queden pendientes en el gestor no significa que esté radicado. Revisa leerRadicacion antes de decir en qué va.
`,
  },
};

export const archivosDeSkills = Object.fromEntries(
  Object.entries(SKILLS).map(([nombre, { descripcion, cuerpo }]) => [
    `${nombre}/SKILL.md`,
    `---\nname: ${nombre}\ndescription: ${JSON.stringify(descripcion)}\n---\n\n${cuerpo}`,
  ]),
);

let catalogo: Promise<SkillCatalog | null> | undefined;

/** Se arma una vez por instancia. Si falla, el conector sigue sin skills: son una ayuda y no pueden tumbar las herramientas. */
export function catalogoDeSkills(): Promise<SkillCatalog | null> {
  catalogo ??= SkillsExtension.load(memorySkillFiles(archivosDeSkills), { strict: true }).catch((err: unknown) => {
    console.error("mcp: no se pudieron cargar las skills:", err);
    return null;
  });
  return catalogo;
}
