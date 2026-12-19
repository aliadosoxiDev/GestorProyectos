import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import { crearRequisitos } from "@test/db/fixtures";
import { codigoEnUso } from "./codigo-en-uso";
import { crearRequisito } from "./crear-requisito";
import { moverRequisito } from "./mover-requisito";

const lista = { modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad" } as const;
const datos = { codigo: "R09", nombre: "Nuevo", descripcion: "Soporte nuevo", categoria: "General", documento: "mga" as const, responsable: null, obligatorio: true, exigibleDesde: "estructuracion" as const, verificaCon: "expediente" as const, exceptuable: false, comprobaciones: [] };

async function codigosEnOrden() {
  const filas = await db
    .select({ codigo: requisitos.codigo })
    .from(requisitos)
    .where(and(eq(requisitos.modalidad, lista.modalidad), eq(requisitos.opcion, lista.opcion), eq(requisitos.fase, lista.fase)))
    .orderBy(asc(requisitos.orden));
  return filas.map((f) => f.codigo);
}

describe("catálogo de requisitos contra Postgres", () => {
  it("crea al final de su lista y rechaza un código repetido", async () => {
    await crearRequisitos([{ codigo: "R01" }, { codigo: "R02" }, { codigo: "R01", opcion: "convenio" }]);

    expect(await crearRequisito(lista, datos)).not.toBeNull();
    expect(await codigosEnOrden()).toEqual(["R01", "R02", "R09"]);
    expect(await crearRequisito(lista, { ...datos, nombre: "Otro" })).toBeNull();
    // El mismo código en otra lista no choca.
    expect(await crearRequisito({ ...lista, opcion: "convenio" }, datos)).not.toBeNull();
  });

  it("codigoEnUso ignora al requisito que se edita", async () => {
    const [r1] = await crearRequisitos([{ codigo: "R01" }, { codigo: "R02" }]);
    expect(await codigoEnUso(lista, "R01", r1.id)).toBe(false);
    expect(await codigoEnUso(lista, "R02", r1.id)).toBe(true);
  });

  it("mueve entre los de su estado y renumera aunque haya empates", async () => {
    const filas = await crearRequisitos([{ codigo: "R01" }, { codigo: "R02", activo: false }, { codigo: "R03" }]);
    await db.update(requisitos).set({ orden: 0 });
    const r3 = filas.find((f) => f.codigo === "R03")!;

    expect(await moverRequisito(r3.id, "subir")).toBe(true);
    expect(await codigosEnOrden()).toEqual(["R03", "R02", "R01"]);
    expect(await moverRequisito(crypto.randomUUID(), "subir")).toBe(false);
  });
});
