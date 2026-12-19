-- Etapa desde la que se exige y cómo se verifica cada requisito del catálogo cargado (contenido/requisitos/*.json).
-- Los requisitos creados en la app conservan los valores por defecto.
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-03A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-03A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-04A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-04A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-06A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-06A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12C';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12C';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12D';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12D';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12E';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12E';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12F';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-12F';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-14';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'OXIR-14';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-03A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-03A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-04A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-04A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10C';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10C';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10D';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-10D';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_reconstruccion' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'OXIRP-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-01A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-02A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-02B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-10A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-12';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-12F';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-13A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-14';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-15';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'factibilidad' AND "codigo" = 'CNV-16';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-01A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-02A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-02B';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-12';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-14';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'convenio' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRC-15';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-02A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-10A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-12';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-12F';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-13A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-14';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-15';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'factibilidad' AND "codigo" = 'ORD-16';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-01';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-02';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-02A';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-03';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-04';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-05';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-06';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-07';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'formulacion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-08';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'modelo' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-09';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-10';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-11';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-12';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'radicacion', "verifica_con" = 'tercero' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-13';
--> statement-breakpoint
UPDATE "requisitos" SET "exigible_desde" = 'estructuracion', "verifica_con" = 'expediente' WHERE "modalidad" = 'oxi_tradicional' AND "opcion" = 'fiducia' AND "fase" = 'prefactibilidad' AND "codigo" = 'PRF-14';
