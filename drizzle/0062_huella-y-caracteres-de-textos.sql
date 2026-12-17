-- Rellena la huella y el largo de los textos ya extraídos. Desde ahora los calcula
-- guardarTextoDocumento al guardar, con la misma expresión (la de huellaTexto).
UPDATE "textos_documento"
SET "huella" = left(encode(sha256(convert_to("texto", 'UTF8')), 'hex'), 16),
    "caracteres" = char_length("texto")
WHERE "texto" IS NOT NULL;
