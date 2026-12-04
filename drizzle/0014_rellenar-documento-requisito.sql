-- Asigna a cada requisito el entregable en que se verifica. Sale de la categoría,
-- con las excepciones que se acreditan con un certificado o con documentos del
-- contribuyente. Es la misma regla con que se completaron data/requisitos/*.json.
UPDATE "requisitos" SET "documento" = (CASE
  WHEN "codigo" LIKE '%-01A' THEN 'contribuyente'
  WHEN "codigo" IN ('OXIR-03A', 'OXIRP-03A', 'OXIR-12B', 'OXIRP-10B', 'CNV-15', 'PRC-14') THEN 'certificados'
  WHEN "categoria" = 'Presentación' THEN 'carta'
  WHEN "categoria" = 'Riesgos' THEN 'riesgos'
  WHEN "categoria" = 'Estudios técnicos' THEN 'estudios'
  WHEN "categoria" = 'Presupuesto y costos' THEN 'presupuesto'
  WHEN "categoria" = 'Predio' THEN 'predio'
  WHEN "categoria" = 'Certificaciones de la entidad territorial' THEN 'certificados'
  WHEN "categoria" = 'Requisitos sectoriales' THEN 'sectoriales'
  ELSE 'mga'
END)::"documento_requisito"
WHERE "documento" IS NULL;
