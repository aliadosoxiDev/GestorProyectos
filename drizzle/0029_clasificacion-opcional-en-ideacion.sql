ALTER TABLE "proyectos" ALTER COLUMN "entidad" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "modalidad" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "modalidad" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "opcion" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "opcion" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "fase" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "fase" DROP NOT NULL;