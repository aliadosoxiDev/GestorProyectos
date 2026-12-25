# En el hilo de la idea, Hugo perdió su respuesta por llamar a una herramienta después de escribirla

**Fecha:** 2026-12-20
**Entorno:** local (Qwen4 35B A3B en el worker local, esfuerzo Bajo, Langfuse local)
**Impacto:** el equipo pidió pasar el proyecto a OXI-R y en el hilo solo vio una nota final sobre
el chequeo de pendientes. La respuesta con el cambio, el alcance financiable y la afectación por
acreditar se escribió y se descartó. El ajuste sí se lanzó bien. Además, el mensaje quedó con un
enlace a `prueba.pdf`, un documento de una línea que nadie pidió. El mismo descarte podía pasar en
los hilos de las fases (`conversar-fase`).

## Síntoma

En el hilo de un proyecto de conectividad y dotación TIC en Risaralda, el equipo escribió "este
proyecto debe ser oxi r". Hugo mostró 3 pasos (dos búsquedas en la biblioteca y "Revisó qué le
falta al proyecto") y contestó solo:

> Un detalle del chequeo de pendientes: el sistema sigue marcando "falta elegir la modalidad"
> porque la ficha vigente aún está en la ordinaria […] pídanlosme ahí.

El mensaje guardado en `mensajes_hilo` termina con el enlace "Descargar prueba.pdf".

## Diagnóstico

1. En Langfuse local (v4, solo API v2) se leyeron las observaciones del turno:

   ```bash
   eval "$(grep -E '^LANGFUSE_' .env.local | sed 's/^/export /')"
   curl -s -u "$LANGFUSE_PUBLIC_KEY:$LANGFUSE_SECRET_KEY" \
     "$LANGFUSE_BASE_URL/api/public/v2/observations?fields=core,basic,usage,io,metadata&fromStartTime=2026-12-20T15:00:00Z&limit=200"
   ```

   `.env.local` tampoco se puede cargar con `source`. La sesión de Langfuse es el id del proyecto.

2. El trabajo de `conversar-idea` tuvo 4 pasos:

   | Paso | Llamadas | Texto |
   |---|---|---|
   | 1 | `buscarEnReferencia` ×2 (Anexo 1 OXI-R educación, Manual Operativo OXI-R) | ninguno |
   | 2 | `generarDocumento` con `{"titulo":"Prueba","secciones":[{"encabezado":"","texto":"x"}]}` | ninguno |
   | 3 | `queFalta` | la respuesta completa: "Confirmo el cambio: el proyecto queda como OXI-R…", con cinco puntos y citas por página |
   | 4 | ninguna | la nota sobre el chequeo de pendientes |

   En el paso 3 el razonamiento dice "Oops, I accidentally called generarDocumento with a test".

3. `conversar.ts` vaciaba el texto en cada `tool-call` para descartar anuncios como "voy a buscar".
   Aquí el modelo contestó primero y verificó después con `queFalta`, así que la respuesta se borró y
   quedó solo lo que escribió en el último paso. `conversar-fase.ts` tenía la misma regla.

4. `generarDocumento` no exigía contenido: generó el PDF de una línea, lo subió a Storage y
   `conDescargas` le agregó el enlace a la respuesta. La lista de pasos de la idea no muestra
   `generarDocumento`, por eso el equipo vio 3 pasos y no 4.

## Causa

La respuesta se definía como "lo escrito después de la última herramienta". Esa regla supone que
el modelo nunca llama herramientas después de contestar. Qwen sí lo hace.

## Medidas

- `src/features/conversaciones/respuesta-turno.ts` arma la respuesta de los hilos de la idea y de
  las fases. Antes de una herramienta, un texto de menos de 280 caracteres se descarta como anuncio y
  uno más largo se conserva. Lo que venga después se agrega en un párrafo aparte.
- `generarDocumento` rechaza un documento con menos de 40 caracteres de texto y devuelve un error al
  modelo sin generar ni subir nada. Las reglas de documentos prohíben llamarla para probarla.
- Pruebas: `respuesta-turno.test.ts` reproduce el turno (respuesta larga, herramienta y nota), y
  `generar-documento.test.ts` comprueba el rechazo del documento "x".

## Pendiente

- Si el modelo contesta, verifica y después reescribe la respuesta entera, el equipo verá las dos
  versiones. No se ha visto, pero se revisará si aparece en las trazas.
- El archivo `prueba.pdf` y su enlace siguen en el proyecto local. Se pueden borrar a mano.

## Después: el relleno al final (2026-12-24)

El caso contrario también apareció, con Qwen y con DeepSeek. Hugo contestaba, dejaba los botones con
`sugerirRespuestas` y el motor le pedía escribir otra vez, así que agregaba una frase que repetía lo dicho.
Desde `e617433` el turno termina ahí si la respuesta ya está escrita (`contestoYSugirio` en
`src/features/conversaciones/respuesta-turno.ts`). Se ahorra además una llamada al modelo.
