-- El BPIN tiene 13 o 14 dígitos. Los códigos más cortos que se guardaron en ese campo son el ID MGA del proyecto.
UPDATE "proyectos" SET "id_mga" = "bpin", "bpin" = NULL WHERE "id_mga" IS NULL AND "bpin" ~ '^[0-9]{1,12}$';
