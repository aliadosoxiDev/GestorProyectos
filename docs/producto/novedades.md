# Novedades: qué hay de nuevo en la app

Al entrar, cada persona ve un aviso con lo que cambió desde la última vez que lo cerró. Si no hay
nada nuevo, no sale. El historial completo está en `/novedades`, en el menú de la cuenta.

## Cómo funciona

- Los textos viven en `src/features/novedades/novedades.ts` y salen con el deploy que trae el
  cambio, así que nunca anuncian algo que todavía no está. No se editan desde la app.
- Cada publicación lleva un `numero` consecutivo. La tabla `novedades_vistas` guarda el más alto que
  cerró cada persona, y el aviso muestra los que siguen. Vale en todos sus dispositivos.
- Quien entra por primera vez ve solo la última publicación.
- Cerrar el aviso de cualquier forma lo da por visto. Cerrar la pestaña sin cerrarlo, no.
- El aviso se decide al cargar la app. Una pestaña abierta durante un deploy lo muestra al recargar.

## Cómo se lee

- El aviso muestra hasta tres cambios destacados con su texto. Los demás van debajo, en «También
  cambió», como títulos que se abren. Si son más de seis, salen cinco y un botón para ver el resto.
- Si se juntan varias publicaciones sin ver, los tres destacados son los más recientes. Los que no
  caben pasan a «También cambió».
- Cada cambio puede traer un enlace a donde se usa. Va directo si hay un proyecto abierto o si solo
  existe uno. Si no, pregunta en cuál, con los quince que se movieron más recientemente. Seguir el
  enlace desde el aviso también lo da por visto.
- `/novedades` ordena cada publicación igual que el aviso. El menú de la cuenta muestra el día de la
  última.

## Cómo publicar

1. Agrega una entrada arriba de `NOVEDADES` con el siguiente `numero` y la fecha del deploy. Si la
   de arriba no se ha desplegado, suma el cambio a esa: una publicación por deploy, no por commit.
2. Elige el tipo de cada cambio: `nuevo`, `mejora` o `arreglo`.
3. Escribe para quien usa la app: qué puede hacer ahora y dónde. Los cambios internos, de
   rendimiento o de medición no van.
4. Marca con `destacado` entre uno y tres: lo que cambia una tarea de todos los días o mueve algo de
   sitio. Su texto debe caber en dos o tres líneas.
5. Pon en `lugar` la carpeta del escritorio donde se usa, o `"proyecto"` si es el chat con Hugo o los
   datos del proyecto. Sin `lugar` no hay enlace.

Una publicación ya desplegada se puede corregir, pero lo que se le agregue no le avisa a quien ya
la cerró. El orden, los números, los destacados y los enlaces los vigila
`src/features/novedades/novedades.test.ts`.
