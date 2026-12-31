# Hugo leyó un cronograma con la herramienta y lo pintó a mano

**Fecha:** 31 de diciembre de 2026
**Entorno:** producción (DeepSeek V4.1 Flash en DeepInfra)
**Impacto:** el cronograma salió con fechas corridas de más o de menos y notas falsas. Se detectó al revisar la traza, el mismo día en que se publicó la herramienta para correrlo.

## Síntoma

El turno tomó 250 segundos y entregó un Excel. Nada avisó que estaba mal:

- Lo demás se corrió cuatro meses exactos, y la gerencia, cuatro meses y trece días.
- Los términos de referencia que hace la gerencia (4.3) empezaban el 1 de diciembre, dos semanas antes de contratarla.
- Una nota decía 15 meses y otra «tres meses antes», y ninguna era cierta.
- No dijo que dos actividades ya habían pasado, ni que la fecha de las pólizas la puso él.

## Causa

Hugo abrió el libro con `leerCronograma`, dudó de cómo se corren las demás, hizo la cuenta actividad por actividad y las pintó
con `ejecutarCodigo`. La herramienta que lo calcula, `cambiarCronograma`, no la llamó.

- **Usarla era una instrucción.** El otro camino seguía abierto y nada comparaba cuál se usó.
- **Se había medido con un chat vacío.** El de producción traía quince mensajes, con archivos anteriores ya corridos por meses
  completos.
- **El control miraba el largo de las barras y las fechas declaradas**, y las dos cosas cuadraban.

## Solución

1. Si Hugo ya leyó el cronograma con la herramienta, abrirlo con código se le devuelve. Si aun así un script le mueve las fechas,
   el Excel no se entrega.
2. Al leerlo recibe cómo se corren las demás, que era la duda.
3. Las fechas de las notas las pone el código, y se avisa si algo empieza antes que el contrato de su responsable.

Cómo funciona está en [Documentos de Hugo](../producto/documentos-de-hugo.md#plazos-y-cronogramas) y la medición, en
[Medir a Hugo](../operaciones/eval-chat.md#con-los-intentos-anteriores-en-el-chat).

## Lo que salió después

El arreglo se midió con el mismo cronograma, y la instrucción nueva traía de ejemplo la respuesta de ese caso. Al probar con
seis inventados, de otra forma, aparecieron cuatro fallas más: barras cortadas, actividades anteriores que se corrían, X
cambiadas por color y un mes de más. Se arreglaron el mismo día
([los números](../operaciones/eval-chat.md#con-cronogramas-de-otra-forma)).

## Lo que queda abierto

- Falta verlo en producción con un pedido real del equipo.
- Los cronogramas con meses sin año, como la plantilla de la app, todavía van con código.
- Al alargar una actividad, sus informes mensuales se corren con el final y los primeros meses quedan sin informe.

## Lo que enseñó

- **Una herramienta nueva no sirve si el camino viejo sigue abierto.**
- **Se mide con el chat como está en producción**, con sus intentos anteriores, y no solo con uno vacío.
- **Un arreglo medido con un solo archivo puede servir solo para ese archivo.**
