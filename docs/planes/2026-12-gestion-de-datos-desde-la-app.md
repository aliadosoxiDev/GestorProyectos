# Gestión de los datos de referencia desde la app

Hoy los datos que guían a la IA solo los cambia un desarrollador:

| Qué | Dónde vive | Cómo se cambia |
|---|---|---|
| Catálogo de requisitos (listas de la ART) | Tabla `requisitos`, cargada desde `data/requisitos/*.json` | `pnpm db:seed` |
| Biblioteca de referencia (manuales, anexos, plantillas) | `data/referencia/`: manifiesto, índice y textos | `pnpm referencia:extraer` con los originales en una carpeta local, y commit |

Quien sabe cuándo la ART publica un anexo nuevo o cuándo cambia un requisito es el equipo de
Aliados Oxi. Este plan los deja administrar esos datos desde la app, por fases.

## Permisos

Todas las personas autorizadas ven los datos. Solo las de `ADMIN_EMAILS` los editan, porque un
cambio afecta las evaluaciones de toda la cartera. Sin la variable, fuera de producción todas son
administradoras, igual que `ALLOWED_EMAILS` (`src/lib/correos.ts`). `requireUser()` devuelve
`admin` y cada Server Action que edita lo comprueba.

## Fase 1. Catálogo de requisitos

La pantalla `/requisitos` muestra una lista por modalidad, opción y fase, con los requisitos
inactivos al final. Quien administra crea, edita, reordena, desactiva y reactiva requisitos.

- **La base manda.** `pnpm db:seed` solo inserta los códigos que no existen: es la carga inicial
  de una base nueva y ya no pisa lo editado en la app ni desactiva lo que falte en el JSON. Los
  archivos de `data/requisitos/` quedan como semilla y pueden quedar desfasados.
- **Nada se borra.** Un requisito se desactiva: deja de evaluarse y de mostrarse en el
  expediente, y las evaluaciones anteriores conservan su resultado.
- **Las evaluaciones guardan el requisito como era.** `resultados_requisito` copia el código, el
  nombre y si era obligatorio al momento de evaluar. Antes, cambiar el nombre de un requisito
  cambiaba lo que mostraba una evaluación ya hecha.
- **Una lista por opción.** Las listas OXI-R son iguales para Fiducia y Convenio, pero se guardan
  una vez por opción. Un cambio en la app se hace en cada una.

## Fase 2. Biblioteca de referencia

Pasa la biblioteca del repositorio a la base y a Storage:

1. Tablas `documentos_referencia` (los campos de `data/referencia/fuentes.json`, huella, tokens,
   versión y estado) y `secciones_referencia` (texto por sección). Los originales van al bucket
   privado.
2. Subir un original dispara una función de Inngest que extrae el texto con el extractor del
   expediente, parte el Anexo 1 por línea de inversión y calcula tokens y huella.
3. Cada documento tiene versiones. La nueva queda en borrador hasta que alguien la publica, y la
   anterior sigue en uso. Si el Anexo 1 nuevo no se puede partir por línea, se muestra el error.
4. `INDICE` (`src/features/referencia/server/referencia.ts`) pasa a leerse de la base con caché, y
   la relación entre línea de inversión y sección del Anexo 1 (`SECCION_ANEXO_1`) pasa a ser un
   dato.
5. Cada evaluación guarda qué versión de cada documento recibió.

Lo que hoy da el diff de Git (ver qué cambió entre versiones) lo darían las versiones guardadas.

## Estado

Fase 1 implementada (dic. 2026). La fase 2 sigue abierta.

## Pendientes

- Aplicar un cambio a la vez en las listas OXI-R de Fiducia y Convenio.
- Fase 2 completa.
- ¿Las líneas de inversión admitidas por opción (`lineasAdmitidas` en
  `src/features/proyectos/lineas-inversion.ts`) también se editan en la app?
