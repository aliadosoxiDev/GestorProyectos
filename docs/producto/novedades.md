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

## Cómo publicar

1. Agrega una entrada arriba de `NOVEDADES` con el siguiente `numero` y la fecha del deploy. Si la
   de arriba no se ha desplegado, suma el cambio a esa: una publicación por deploy, no por commit.
2. Elige el tipo de cada cambio: `nuevo`, `mejora` o `arreglo`.
3. Escribe para quien usa la app: qué puede hacer ahora y dónde. Los cambios internos, de
   rendimiento o de medición no van.

Una publicación ya desplegada se puede corregir, pero lo que se le agregue no le avisa a quien ya
la cerró. El orden y los números los vigila `src/features/novedades/novedades.test.ts`.
