-- El borrador pasa a llamarse expediente: es la primera parte de la estructuración.
-- Se renombra antes de que la migración siguiente recree el tipo, para que los
-- proyectos que estaban en borrador conserven su lugar en el tablero.
ALTER TYPE "public"."estado_proyecto" RENAME VALUE 'borrador' TO 'expediente';
