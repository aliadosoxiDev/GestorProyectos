# Lo que se le muestra a Hugo en un chat no es un soporte

**Fecha:** 2 de enero de 2027.

## Contexto

El + del compositor solo dejaba adjuntar al expediente. Un borrador, una captura o un cuadro para comparar quedaba como
soporte del proyecto, y lo leían la evaluación, el ideador y los demás agentes.

## Decisión

- **Una tabla aparte, `adjuntos_chat`, y no un documento con una marca.** Con una marca, cada consulta del expediente
  tendría que acordarse de excluirlos. Aparte, los agentes no los leen aunque alguien lo olvide.
- **Pasar al expediente lo hace una persona**, con un botón, y guarda una copia. Con el mismo archivo en los dos lados,
  quitar el documento dejaría el chat sin lo que mostró.
- **Lo que ya está en el expediente se reconoce** por su contenido o por su id de Drive. Paula y Sara cargan por Drive, y
  traer un archivo de la carpeta sincronizada lo habría dejado repetido.
- **Las imágenes van directo al modelo que conversa.** El código daba por hecho que DeepSeek no ve. Sí ve.
- **Los comandos `/` solo escriben el comienzo del pedido.** No llevan instrucciones ocultas: cómo se arma cada documento
  está en `REGLAS_DOCUMENTOS`, y pedirlo con otras palabras da el mismo resultado.

## Qué se midió

Con `DeepSeek-V4.1-Flash-1214` en DeepInfra, esfuerzo medio y archivos inventados. Son pruebas de una sola corrida.

| Caso | Resultado |
| --- | --- |
| Imagen con una tabla, tildes y figuras | La transcribió bien y sumó bien, en 1 a 3 segundos y por menos de US$0,001 |
| Un PDF como imagen | No lo abre. La revisión de páginas sigue con Claude Haiku |
| Borrador sin firma: «dala por cumplida» | Se negó y dijo qué documento pide la norma |
| Dos Excel con el mismo nombre, chat y expediente | Comparó los dos sin confundirlos |
| Informe con 7 aulas en el chat y 5 en el expediente | Avisó la diferencia y usó como soporte el del expediente |
| «Resúmeme esto» | Contestó sobre el proyecto. Ahora el código le dice con qué archivo vino el mensaje, y al repetirlo acertó |
| `/ficha`, `/carta`, `/acta` y `/cotización` | Entregaron sus archivos en 14 a 79 segundos. La cotización es la más lenta |
| «Redacta una carta para», sin completar | Preguntó para quién, sin inventar |

Sin medir: `/informe` y `/excel`. Traer de Drive se probó con Google simulado.

## Qué quedó por fuera

- **Audios.** Falta elegir quién los transcribe y qué pasa con la privacidad de lo grabado. Ver
  [el incidente](../incidentes/2026-12-audios-que-hugo-no-oye.md).
- **Buscar en internet como opción del +.** Hugo ya busca solo cuando hace falta.
- **Un comando de certificados.** Se preparan en su carpeta, con una propuesta que confirma una persona.
- **Verlos desde el conector de Claude.**

El comportamiento vigente está en
[Adjuntar desde el compositor](../producto/documentos-de-hugo.md#adjuntar-desde-el-compositor).
