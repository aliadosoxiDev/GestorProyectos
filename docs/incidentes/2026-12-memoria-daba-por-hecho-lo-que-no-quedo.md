# La memoria del proyecto daba por hecho lo que el equipo deshizo o nunca confirmó

**Fecha:** 2026-12-24 y 2026-12-25
**Entorno:** local (Qwen), y medido también con DeepSeek. El primer caso ya estaba en producción.
**Impacto:** proyectos de prueba. Otro chat del mismo proyecto podía tomar como vigente un cambio que ya no
existía.

## Síntoma

- **Deshecho:** Hugo acortó el nombre del proyecto y el equipo lo deshizo. La memoria siguió diciendo "Nombre
  del proyecto acortado".
- **Sin confirmar:** el equipo pidió dejar solo Salento, Hugo propuso rehacer la idea con una tarjeta y nadie
  la confirmó. La memoria la anotó como propuesta pendiente. Al escribirle "mejor dejemos los tres
  municipios", Hugo pidió rechazar "desde el panel" una tarjeta que ya había vencido sola.

## Causa

La memoria se escribe con el texto del turno, justo al guardar la respuesta. Lo que pasa después no es un
mensaje: deshacer, confirmar una tarjeta o dejarla vencer son acciones sobre el proyecto. El modelo que
resume no tenía cómo saberlo.

## Lo que se probó

| Caso | Con el modelo | Con el código |
|---|---|---|
| Deshecho | Se le pidió quitar la línea vieja: a veces la dejaba y a veces borraba una decisión vigente | Agrega una línea que dice qué se deshizo y no borra nada |
| Sin confirmar | Una regla general en las instrucciones: en 3 de 6 corridas anotó el cambio como **decidido**, peor que antes | El turno va marcado con `tarjetaSinConfirmar`: 0 de 10 lo anotaron |

Con la línea de lo deshecho, al menos 5 de 6 respuestas de Hugo dijeron que el cambio ya no estaba. Sin ella,
ninguna.

## Solución

- `6f3f8f6`: al deshacer, `src/inngest/edicion-deshecha.ts` avisa y `notaDeshecho` escribe la línea.
- `cacf2e7`: `obtenerTurno` marca el turno que dejó una tarjeta sin confirmar, y la nota que Hugo relee dice
  que la tarjeta venció y que no hay nada que rechazar.

## Lo que queda abierto

- **Un mensaje que aprueba y además fija una preferencia** ("apruébala, y de ahora en adelante sin
  centavos"). La preferencia se guardó 5 de 5 veces con DeepSeek y 3 de 5 con Qwen.
- **Confirmar no escribe en la memoria.** Lo confirmado se ve en el estado del proyecto, no en el resumen.
- Las líneas que ya estaban guardadas no cambian. Se corrigen a mano en **Memoria**.

## Lo que enseñó

- **Lo que el código sabe se le entrega al modelo como dato del turno, no como regla general.** Describirle
  cómo funcionan las tarjetas no sirvió. Decirle que esta quedó sin confirmar, sí.
- **Agregar es más seguro que borrar** cuando quien decide qué borrar es un modelo.
- **Una regla nueva se mide antes de darla por buena.** La primera parecía obvia y empeoró el resultado.
