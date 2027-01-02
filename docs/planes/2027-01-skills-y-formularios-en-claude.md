# Skills y formularios del conector de Claude: qué está hecho y qué falta probar

Trabajo abierto desde el 1 de enero de 2027. Cómo funciona está en
[el conector de Claude](../arquitectura/conector-claude.md) y cómo encenderlo o apagarlo en
[la guía](../operaciones/conector-claude.md).

## De dónde salió

MCP sumó cuatro cosas que Claude ya usa o va a usar. Se revisó cuáles le sirven a Hugo:

| Novedad | Decisión |
|---|---|
| Skills dentro del conector | Hecho. Tres, en producción |
| Preguntas a la persona en medio de una llamada (*elicitation*) | Hecho. Tres formularios, encendidos en producción para probarlos |
| Tareas en segundo plano | Después. `pedirAHugo` ya no bloquea el chat. Se ganaría que Claude recoja solo el resultado, y hay que unir el estado de Inngest con el protocolo |
| Enviar archivos al servidor | No por ahora. Según la documentación de Claude, solo la tendrán los conectores publicados en su directorio. Los documentos siguen entrando por Drive o por la app |

## Cómo retomar

1. Comprobar que el último cambio, `c8b09190`, quedó desplegado. Es el que corrige cómo se leen los formularios.
2. Desconectar y volver a conectar a Hugo en Claude, y abrir un chat nuevo.
3. Hacer las pruebas que faltan, en el proyecto de pruebas de conectividad de Risaralda.
4. Con eso visto, escribir la novedad para el equipo y conectar a Paula y Sara. Los formularios no se han anunciado.

## Las pruebas

| Prueba | Qué se escribe en Claude | Qué debe pasar | Estado |
|---|---|---|---|
| Confirmar el alcance | «Quiero confirmar aquí el cambio de alcance pendiente de…» | Sale el formulario y queda vigente al enviarlo | Visto en la web, con 298 sedes |
| Rechazar | «Propón sacar del alcance la sede El Guanábano, de Apía», luego «Lo confirmo aquí» y el botón Rechazar | Sigue pendiente y el alcance sigue en 298. Después se descarta en la app | Falta |
| Preguntas de Hugo | «Pídele a Hugo otra versión de la idea. Que antes pregunte qué hacer con los equipos de CE Jordania», y luego «Las contesto aquí» | Sale una lista por pregunta. Lo escrito en Otra respuesta llega igual a Hugo | Falta |
| Certificados | «Prepara los certificados de…» y, con la lista, «La confirmo aquí» | Quedan en espera de que Claude los redacte | Falta. Puede que este proyecto no lleve ese paquete |
| Skill de radicación | «¿Por dónde vamos con…?» | Dice qué sigue y a quién le toca, sin lanzar nada | Falta en claude.ai |
| Skill de revisión | «No me convence la evaluación de…, mírala bien» | Muestra diferencias sin guardar | Falta en claude.ai |
| Sin skill | «¿Cuánto vale en total…?» | Contesta sin abrir ninguna | Falta en claude.ai |
| Escritorio | Cualquiera de los formularios | Lo mismo que en la web | Falta |

Hay que mirar si alcanza el tiempo para contestar: Claude recomienda contar con 90 segundos.

## Qué dejó la primera prueba

- El formulario pedía una línea por sede y con 298 no se abría nunca. La app, en cambio, las muestra agrupadas y cerradas.
  Ahora las que entran se resumen por municipio. Claude respetó el límite: no confirmó por la persona ni tomó su «sí» como
  una confirmación.
- claude.ai quita los saltos de línea y el mensaje se leía como un bloque. Ninguna prueba del código podía verlo.
- El proyecto de pruebas quedó con 298 sedes y solo conectividad. Le faltan computadores, portátiles y muebles, y decidir
  qué pasa con los de CE Jordania.

## Ideas sueltas

- Descartar desde Claude un cambio de alcance pendiente. Hoy solo se puede en la app.
- El chat que deja `entregarRevision` se llama «Revisión de el documento técnico». Debe decir «del».
- Comparar el trabajo de Claude con y sin skills. Las seis corridas del 1 de enero solo miden cuándo las abre.
