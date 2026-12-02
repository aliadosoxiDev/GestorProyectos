# Documentación

El `README.md` de la raíz cubre stack, estructura, entorno local y convenciones. Aquí va lo que
no cabe ahí: cómo funciona cada parte, por qué se decidió así y qué falló.

## Cómo se organiza

Las carpetas clasifican por **función del documento**, no por el cambio que lo originó. Cada una
se crea con su primer documento.

| Carpeta | Qué contiene |
|---|---|
| `arquitectura/` | Cómo funciona hoy el sistema |
| `producto/` | Comportamiento vigente por dominio (proyectos, evaluaciones…) |
| `referencia/` | Consulta: modelos, prompts, catálogos, tablas |
| `operaciones/` | Runbooks, configuración externa, procedimientos manuales |
| `decisiones/` | Decisiones técnicas todavía vigentes y su porqué |
| `incidentes/` | Fallos con diagnóstico o medidas reutilizables |
| `planes/` | Propuestas no implementadas o trabajo abierto |
| `archivo/` | Cambios ya completados; **no** son fuente de verdad |

## Reglas

1. Un documento empieza con un único título `#`.
2. `arquitectura/` y `producto/` describen el estado actual, nunca una cronología. El relato de
   cómo se llegó ahí va a `archivo/` o queda en Git.
3. Las series temporales llevan prefijo `AAAA-MM` (`incidentes/2026-12-timeout-evaluacion.md`).
4. Un plan no implementado vive en `planes/`, no en `arquitectura/`. Al implementarse, lo
   vigente pasa a `arquitectura/` o `producto/` y el plan se archiva.
5. Todo documento nuevo se enlaza desde este índice en el mismo cambio.
6. Al mover o renombrar un documento o un archivo de código citado, se actualizan los enlaces en
   el mismo cambio. Los documentos que registran un momento (`archivo/`, `incidentes/`) conservan
   las rutas de su fecha.

## Índice

### Decisiones

- [2026-12 El chat del expediente corre en un route handler, no en Inngest](decisiones/2026-12-chat-en-route-handler.md)

### Planes

- [2026-12 Chat del expediente: siguientes fases y qué reutilizar de licitarus](planes/2026-12-chat-expediente-siguientes-fases.md)

### Incidentes

- [2026-12 Subida de documentos falla con `42P10` en Supabase local](incidentes/2026-12-storage-subida-42p10.md)
