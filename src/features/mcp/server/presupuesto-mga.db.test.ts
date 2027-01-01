import { desc, eq } from "drizzle-orm";
import pedidos from "@test/fixtures/herramientas-estructuracion-risaralda.json";
import { comprobarVersion } from "../data/comprobar-version";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db";
import { alcances, documentos, textosDocumento, mensajesFase, proyectos, presupuestos } from "@/db/schema";
import { deshacerCambioDeHugo } from "@/features/agentes/actions";
import { listarMensajesHiloFase } from "@/features/agentes/data/listar-mensajes-hilo-fase";
import { listarMensajesProyecto } from "@/features/agentes/data/listar-mensajes-proyecto";
import { listarMensajesFase } from "@/features/agentes/data/listar-mensajes-fase";
import { historialParaHugo, filaAMensajeFase } from "@/features/agentes/mensajes";
import { accesosDelMensaje } from "@/features/agentes/domain/accesos";
import { deshacerEdicionFase } from "@/features/agentes/data/deshacer-edicion-fase";
import { guardarModeloMga } from "@/features/mga/data/guardar-modelo-mga";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { solicitarArmado } from "@/features/presupuesto/data/solicitar-armado";
import { obtenerMarcaCambios } from "@/features/proyectos/data/obtener-marca-cambios";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { crearProyecto, crearUsuario, crearDocumentoConVersion } from "@test/db/fixtures";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { herramientasMcp } from "./herramientas";

vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: usuario }) }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/inngest/edicion-deshecha", () => ({ avisarEdicionDeshecha: vi.fn() }));
vi.mock("@/inngest/datos-cambiados", () => ({ avisarDatosCambiados: vi.fn() }));
const proyecto = "Puente de pruebas";
const documento = "Oferta.pdf";
const fragmento = "Se necesitan 12 sillas a 250000 pesos por unidad.";
const plazo = "Instalar desde el mes 1 semana 2 durante 4 semanas.";
const poblacion = "La población objetivo es de 12 estudiantes.";
const contrato = "La comisión es de 250000 pesos mensuales durante 12 meses.";
const ajuste = "La nueva comisión es de 290000 pesos mensuales durante 15 meses.";
const texto = [
  fragmento,
  plazo,
  poblacion,
  contrato,
  ajuste,
  "El proyecto se financia en 2027.",
  "El ajuste requiere 15 sillas a 290000 pesos por unidad.",
].join("\n");
let id: string, usuario: string;
beforeEach(async () => {
  vi.mocked(avisarDatosCambiados).mockReset().mockResolvedValue(true);
  usuario = await crearUsuario();
  id = (await crearProyecto({ nombre: proyecto })).id;
  await crearDocumentoConVersion(id, documento);
  const [doc] = await db.select().from(documentos).where(eq(documentos.nombre, documento));
  await db
    .insert(textosDocumento)
    .values({ versionId: doc.versionActualId!, version: VERSION_EXTRACCION, estado: "texto", paginas: 1, texto, caracteres: texto.length });
});
const ejecutar = (nombre: string, datos: object = {}) =>
  herramientasMcp()
    .find((h) => h.nombre === nombre)!
    .ejecutar({ proyecto, ...datos }, usuario);
const oferta = () => ({
  versionEsperada: 0,
  rehacerPorPedidoExplicito: false,
  propuesta: {
    alcance: "Sillas",
    porPresupuestar: ["Sillas"],
    componentes: [
      {
        nombre: "Mobiliario",
        id: null,
        partidas: [
          {
            id: null,
            concepto: "Sillas",
            unidad: "Unidad",
            cantidad: 12,
            cantidadEstimada: false,
            referenciaCantidad: documento + "|" + fragmento,
            bienDelAlcance: null,
            tablaPorMunicipio: null,
            valorUnitario: 250000,
            referenciaPrecio: documento + "|" + fragmento,
            iva: "aparte",
            llevaAiu: false,
            cotizaciones: [],
            precioIncluyeEntrega: true,
            flete: 0,
          },
        ],
      },
    ],
    aiu: null,
    gerencia: null,
    interventoria: null,
    polizas: null,
    encargoFiduciario: null,
    porcentajeContingente: 0,
    referenciaContingente: null,
    observaciones: [] as string[],
  },
  cronograma: {
    actividades: [
      {
        id: null,
        etapa: "ejecucion",
        nombre: "Instalar",
        responsable: "Proveedor",
        mesInicio: 1,
        semanaInicio: 2,
        semanas: 4,
        componenteId: "Mobiliario",
        referencia: documento + "|" + plazo,
      },
    ],
    observaciones: [] as string[],
  },
});
const entregar = (datos = oferta()) => ejecutar("entregarPresupuesto", datos);
const partida = async () => (await obtenerPresupuesto(id))!.presupuesto!.componentes[0].partidas[0];
it("dos entregas simultáneas solo suben una versión y el reintento no avisa otra vez", async () => {
  const marca = await obtenerMarcaCambios(id);
  expect(await ejecutar("leerGuiaPresupuesto")).toMatchObject({ version: 0 });
  const dos = await Promise.all([entregar(), entregar()]);
  expect(dos).toContainEqual(expect.objectContaining({ guardado: true, version: 1 }));
  expect(await entregar()).toMatchObject({ resultado: "ya_estaba" });
  expect(await obtenerMarcaCambios(id)).not.toBe(marca);
  expect(avisarDatosCambiados).toHaveBeenCalledTimes(1);
  const p = await partida();
  expect(p).toMatchObject({
    cantidad: 12,
    valorUnitario: 250000,
    fuenteCantidad: { origen: "expediente", claudePor: usuario },
    fuentePrecio: { claudePor: usuario },
  });
  expect(await ejecutar("leerPresupuesto")).toContain("cantidad:" + p.id);
  expect(await entregar({ ...oferta(), versionEsperada: 1 })).toHaveProperty("error");
  expect(await entregar({ ...oferta(), rehacerPorPedidoExplicito: true })).toHaveProperty("error");
});
it("rechaza cantidad, precio y duración ausentes aunque el documento exista", async () => {
  const datos = oferta();
  Object.assign(datos.propuesta.componentes[0].partidas[0], { cantidad: 13, valorUnitario: 500 });
  datos.cronograma.actividades[0].semanas = 6;
  expect(await entregar(datos)).toMatchObject({
    errores: expect.arrayContaining([expect.stringContaining(".cantidad"), expect.stringContaining(".valorUnitario"), expect.stringContaining(".semanas")]),
  });
  expect(await obtenerPresupuesto(id)).toBeNull();
});
it("no entra mientras Hugo arma, ni después de cerrar el proyecto", async () => {
  await solicitarArmado(id);
  expect(await entregar()).toHaveProperty("error");
  expect(await obtenerPresupuesto(id)).toMatchObject({ version: 0, estado: "armando" });
  await db.update(presupuestos).set({ estado: "listo" }).where(eq(presupuestos.proyectoId, id));
  await db.update(proyectos).set({ estado: "listo" }).where(eq(proyectos.id, id));
  expect(await entregar()).toHaveProperty("error");
  expect(avisarDatosCambiados).not.toHaveBeenCalled();
});
it("una solicitud simultánea de Hugo conserva su corrida", async () => {
  const [, corrida] = await Promise.all([entregar(), solicitarArmado(id)]);
  expect(await obtenerPresupuesto(id)).toMatchObject({ estado: "armando", armandoDesde: corrida });
});
it("el lote es atómico y deshacer impide volver a aplicarlo al reintentar", async () => {
  expect(await entregar()).toMatchObject({ guardado: true });
  const p = await partida();
  const correccion = {
    clave: "cantidad:" + p.id,
    valor: 15,
    cita: { documento, fragmento: "El ajuste requiere 15 sillas a 290000 pesos por unidad." },
    motivo: "Ajuste",
  };
  const datos = { versionEsperada: 1, pedidoExplicito: true, cifras: [correccion] };
  expect(await ejecutar("corregirPresupuesto", { ...datos, cifras: [correccion, { ...correccion, clave: "precio:" + p.id, valor: 7777 }] })).toHaveProperty(
    "errores",
  );
  expect((await partida()).cantidad).toBe(12);
  vi.mocked(avisarDatosCambiados).mockResolvedValueOnce(false);
  expect(await ejecutar("corregirPresupuesto", datos)).toMatchObject({ guardado: true, version: 2, avisado: false, aviso: expect.any(String) });
  expect(await partida()).toMatchObject({ cantidad: 15, fuenteCantidad: { claudePor: usuario, origen: "expediente" } });
  expect(await ejecutar("corregirPresupuesto", datos)).toMatchObject({ resultado: "ya_estaba" });
  const m = await ultimoCambio();
  expect(await deshacerEdicionFase({ proyectoId: id, mensajeId: m.id, usuarioId: usuario })).toMatchObject({ resultado: "deshecha" });
  expect((await partida()).cantidad).toBe(12);
  expect(await ejecutar("corregirPresupuesto", datos)).toMatchObject({ resultado: "deshecho" });
});
it("MGA valida el catálogo, exige la versión, comprueba el fragmento y no confirma", async () => {
  const modelo = modeloCoherente();
  modelo.identificacion.poblacion.objetivo.respaldo = { tipo: "sin_respaldo", nota: null };
  await guardarModeloMga({
    proyectoId: id,
    modelo,
    actualizadoPor: null,
    version: 0,
    fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null },
  });
  const editar = (op: object, bloque = "cifras") => ejecutar("editarModeloMga", { versionEsperada: 1, pedidoExplicito: true, bloque, operaciones: [op] });
  expect(await editar({ op: "cambiarProducto", id: "producto", codigoDnp: "1234567" }, "cadena")).toHaveProperty("error");
  const fuente = { op: "agregarFuente", tipo: "otra", entidad: "Municipio", vigencia: 2028 };
  expect(await editar(fuente, "programacion")).toHaveProperty("error");
  expect(await editar({ ...fuente, cita: { documento, fragmento: "El proyecto se financia en 2027." } }, "programacion")).toHaveProperty("error");
  const op = { op: "fijarDato", ruta: { dato: "poblacion_objetivo" }, valor: 12, cita: { documento, fragmento: poblacion } };
  expect(await editar({ ...op, valor: 17 })).toHaveProperty("error");
  expect(await editar({ ...op, ruta: { dato: "poblacion_afectada" } })).toHaveProperty("error");
  expect(await editar(op)).toMatchObject({ guardado: true, version: 2, coherencia: expect.any(Array) });
  expect((await obtenerModeloMga(id))?.modelo.identificacion.poblacion.objetivo.respaldo).toMatchObject({ tipo: "con_fuente", cita: { claudePor: usuario } });
  expect(await editar({ ...op, valor: 15 })).toHaveProperty("error");
  expect(await editar(op)).toMatchObject({ resultado: "ya_estaba" });
  expect(await ejecutar("leerModeloMga")).toContain('"version":2');
});

it("el alcance vigente aporta la cantidad, y no se puede cambiar por una cita", async () => {
  await db.insert(alcances).values({
    proyectoId: id,
    revision: 3,
    activos: [
      { codigo: "1", nombre: "Escuela", municipio: "Apía", grupo: null, componentes: [{ nombre: "Sillas", cantidad: 25 }], concepto: null, soporte: null },
    ],
  });
  expect(await entregar()).toMatchObject({ guardado: true });
  const p = await partida();
  expect(p).toMatchObject({ cantidad: 25, fuenteCantidad: { origen: "alcance" } });
  const cifras = [{ clave: "cantidad:" + p.id, valor: 12, motivo: "Oferta", cita: { documento, fragmento } }];
  expect(await ejecutar("corregirPresupuesto", { versionEsperada: 1, pedidoExplicito: true, cifras })).toHaveProperty("errores");
  expect(await db.transaction(comprobarVersion(id, "presupuesto", 1, { revision: 2, versiones: [] }))).toBe(false);
});
it("rechaza dentro de la transacción una cita que dejó de ser vigente", async () => {
  const [doc] = await db.select().from(documentos);
  const comprobar = comprobarVersion(id, "presupuesto", 0, { versiones: [doc.versionActualId!] });
  expect(await db.transaction(comprobar)).toBe(true);
  await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, doc.id));
  expect(await db.transaction(comprobar)).toBe(false);
});
it("rehacer con permiso conserva el precio del equipo", async () => {
  await entregar();
  const p = (await obtenerPresupuesto(id))!.presupuesto!;
  const c = p.componentes[0];
  const a = c.partidas[0];
  a.fuentePrecio = { origen: "equipo", referencia: "Corrección", fecha: null };
  a.valorUnitario = 310000;
  await db.update(presupuestos).set({ presupuesto: p, version: 2 }).where(eq(presupuestos.proyectoId, id));
  const datos = oferta();
  Object.assign(datos, { versionEsperada: 2, rehacerPorPedidoExplicito: true });
  Object.assign(datos.propuesta.componentes[0], { id: c.id });
  Object.assign(datos.propuesta.componentes[0].partidas[0], { id: a.id });
  expect(await entregar(datos)).toMatchObject({ guardado: true, version: 3, volver: expect.stringContaining("Usa Deshacer") });
  expect(await partida()).toMatchObject({ valorUnitario: 310000, fuentePrecio: a.fuentePrecio });
});
it("MGA conserva identificadores y deshace el bloque en la app", async () => {
  await guardarModeloMga({
    proyectoId: id,
    modelo: modeloCoherente(),
    actualizadoPor: null,
    version: 0,
    fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null },
  });
  const datos = {
    versionEsperada: 1,
    pedidoExplicito: true,
    bloque: "identificacion",
    operaciones: [{ op: "cambiarNodo", id: "causa", texto: "Falta de reposición" }],
  };
  const marca = await obtenerMarcaCambios(id);
  expect(await ejecutar("editarModeloMga", datos)).toMatchObject({ guardado: true, version: 2 });
  expect((await obtenerModeloMga(id))?.modelo.identificacion.causas[0]).toMatchObject({ id: "causa", texto: "Falta de reposición" });
  expect(await obtenerMarcaCambios(id)).not.toBe(marca);
  const m = await ultimoCambio();
  expect(await deshacerEdicionFase({ proyectoId: id, mensajeId: m.id, usuarioId: usuario })).toMatchObject({ resultado: "deshecha" });
  expect((await obtenerModeloMga(id))?.modelo.identificacion.causas[0]).toEqual(modeloCoherente().identificacion.causas[0]);
});

it("dos correcciones con fuente compartida se guardan y se deshacen juntas", async () => {
  const datos = oferta();
  Object.assign(datos.propuesta, { encargoFiduciario: { valorMensual: 250000, meses: 12, referencia: documento + "|" + contrato } });
  expect(await entregar(datos)).toMatchObject({ guardado: true });
  const cita = { documento, fragmento: ajuste };
  const cifras = [
    { clave: "fiducia:meses", valor: 15, cita, motivo: "Plazo" },
    { clave: "fiducia:valor", valor: 290000, cita, motivo: "Valor mensual" },
  ];
  expect(await ejecutar("corregirPresupuesto", { versionEsperada: 1, pedidoExplicito: true, cifras })).toMatchObject({ guardado: true });
  const fiducia = async () => (await obtenerPresupuesto(id))!.presupuesto!.encargoFiduciario;
  expect(await fiducia()).toMatchObject({ meses: 15, valorMensual: 290000, fuente: { referencia: expect.stringMatching(/Plazo[\s\S]*Valor mensual/) } });
  const m = await ultimoCambio();
  expect(await deshacerEdicionFase({ proyectoId: id, mensajeId: m.id, usuarioId: usuario })).toMatchObject({ resultado: "deshecha" });
  expect(await fiducia()).toMatchObject({ meses: 12, valorMensual: 250000 });
});

it("rechaza un total impuesto y semanas fuera de la plantilla", async () => {
  const datos = oferta();
  Object.assign(datos.propuesta, { total: 17 });
  expect(await entregar(datos)).toHaveProperty("error");
  const otro = oferta();
  otro.cronograma.actividades[0].semanaInicio = 6;
  expect(await entregar(otro)).toMatchObject({ error: expect.stringContaining("semana") });
  expect(await obtenerPresupuesto(id)).toBeNull();
});

it("aplica el objetivo del pedido de Risaralda sin aceptar un precio de chat como cita", async () => {
  const pedido = (id: string) => pedidos.preguntas.find((p) => p.id === id)!.pregunta;
  const objetivo = pedido("cambiar-modelo").split(": ")[1];
  await guardarModeloMga({
    proyectoId: id,
    modelo: modeloCoherente(),
    actualizadoPor: null,
    version: 0,
    fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null },
  });
  const editar = (bloque: string, op: object, versionEsperada: number) =>
    ejecutar("editarModeloMga", { versionEsperada, pedidoExplicito: true, bloque, operaciones: [op] });
  expect(await editar("identificacion", { op: "texto", campo: "objetivoGeneral", texto: objetivo }, 1)).toMatchObject({ guardado: true });
  expect((await obtenerModeloMga(id))?.modelo.identificacion.objetivoGeneral).toBe(objetivo);
  expect(
    await editar(
      "programacion",
      { op: "agregarFuente", tipo: "otra", entidad: "Municipio", vigencia: 2027, cita: { documento, fragmento: "El proyecto se financia en 2027." } },
      2,
    ),
  ).toMatchObject({ guardado: true });
  expect((await db.select().from(mensajesFase)).some((m) => m.texto.includes("se financia en 2027"))).toBe(true);
  await entregar();
  const p = await partida();
  expect(
    await ejecutar("corregirPresupuesto", {
      pedidoExplicito: true,
      versionEsperada: 1,
      cifras: [
        { clave: "precio:" + p.id, valor: 3200000, cita: { documento, fragmento: pedido("corregir-precio-sin-presupuesto") }, motivo: "Solicitud de chat" },
      ],
    }),
  ).toHaveProperty("errores");
});

async function ultimoCambio() {
  const [m] = await db.select().from(mensajesFase).where(eq(mensajesFase.de, "hugo")).orderBy(desc(mensajesFase.createdAt));
  return m;
}
it("Deshacer revierte un primer armado, avisa y deja las copias fuera del chat y de Hugo", async () => {
  const datos = oferta();
  datos.propuesta.observaciones = ["Z".repeat(50000)];
  expect(await entregar(datos)).toMatchObject({ guardado: true });
  const m = await ultimoCambio();
  expect(JSON.stringify(m.datos)).toContain("Z".repeat(50000));
  for (const mensajes of [
    [filaAMensajeFase(m)],
    await listarMensajesHiloFase(m.hiloId),
    await listarMensajesProyecto(id),
    await listarMensajesFase(id, "estructuracion"),
  ]) {
    expect(JSON.stringify(mensajes)).not.toContain("copias");
    expect(JSON.stringify(mensajes).length).toBeLessThan(2000);
    expect(accesosDelMensaje(mensajes.at(-1)!)).toEqual([{ carpeta: "presupuesto" }]);
    expect(JSON.stringify(historialParaHugo(mensajes))).toContain("Claude cambió el presupuesto y el cronograma");
  }
  await deshacerCambioDeHugo({ proyectoId: id, mensajeId: m.id });
  expect(avisarDatosCambiados).toHaveBeenCalledTimes(2);
  expect(avisarDatosCambiados).toHaveBeenLastCalledWith(id);
  expect(await obtenerPresupuesto(id)).toMatchObject({ version: 2, estado: "pendiente", presupuesto: null, cronograma: null, observaciones: [], modelo: null });
  expect(await entregar(datos)).toMatchObject({ resultado: "deshecho" });
  expect(await entregar({ ...oferta(), versionEsperada: 2 })).toMatchObject({ guardado: true, version: 3 });
});
it("Deshacer repone el presupuesto y el cronograma anteriores con sus observaciones", async () => {
  await entregar();
  const antes = await obtenerPresupuesto(id);
  const nuevo = { ...oferta(), versionEsperada: 1, rehacerPorPedidoExplicito: true };
  nuevo.cronograma.actividades[0].nombre = "Instalar equipos";
  expect(await entregar(nuevo)).toMatchObject({ guardado: true });
  await deshacerCambioDeHugo({ proyectoId: id, mensajeId: (await ultimoCambio()).id });
  expect(await obtenerPresupuesto(id)).toMatchObject({
    version: 3,
    presupuesto: antes!.presupuesto,
    cronograma: antes!.cronograma,
    observaciones: antes!.observaciones,
    finalizadoEn: antes!.finalizadoEn,
  });
});
it("Deshacer no pisa un cambio ajeno ni interrumpe el armado de Hugo", async () => {
  await entregar();
  const m = await ultimoCambio();
  const p = (await obtenerPresupuesto(id))!.presupuesto!;
  p.componentes[0].partidas[0].cantidad = 31;
  await db.update(presupuestos).set({ presupuesto: p, version: 2 }).where(eq(presupuestos.proyectoId, id));
  await expect(deshacerCambioDeHugo({ proyectoId: id, mensajeId: m.id })).rejects.toThrow("No se sobrescribió");
  expect((await partida()).cantidad).toBe(31);
  await entregar({ ...oferta(), versionEsperada: 2, rehacerPorPedidoExplicito: true });
  await solicitarArmado(id);
  await expect(deshacerCambioDeHugo({ proyectoId: id, mensajeId: (await ultimoCambio()).id })).rejects.toThrow("No se sobrescribió");
  expect((await obtenerPresupuesto(id))?.estado).toBe("armando");
  expect(avisarDatosCambiados).toHaveBeenCalledTimes(2);
});

async function agregarSoporte(nombre: string, contenido: string) {
  await crearDocumentoConVersion(id, nombre);
  const [doc] = await db.select().from(documentos).where(eq(documentos.nombre, nombre));
  await db
    .insert(textosDocumento)
    .values({ versionId: doc.versionActualId!, version: VERSION_EXTRACCION, estado: "texto", paginas: 1, texto: contenido, caracteres: contenido.length });
  return { documento: nombre, fragmento: contenido };
}

it("coteja el bruto de la corrección y guarda la base, sin cobrar IVA dos veces", async () => {
  await entregar();
  const cita = await agregarSoporte("Cotización nueva.pdf", "Precio por silla $357.000 IVA incluido.");
  const clave = "precio:" + (await partida()).id;
  const corregir = (datos: object) =>
    ejecutar("corregirPresupuesto", { versionEsperada: 1, pedidoExplicito: true, cifras: [{ clave, cita, motivo: "Cotización", valor: 357000, ...datos }] });
  expect(await corregir({})).toMatchObject({ errores: expect.arrayContaining([expect.stringContaining("ivaIncluido")]) });
  expect(await corregir({ ivaIncluido: true, valor: 300000 })).toHaveProperty("errores");
  const invalida = JSON.stringify(await corregir({ clave: "cantidad:inexistente" }));
  expect(invalida).toContain("leerPresupuesto");
  expect(invalida).not.toContain("leerCifrasPresupuesto");
  expect(await corregir({ ivaIncluido: true })).toMatchObject({ guardado: true });
  expect(await partida()).toMatchObject({ valorUnitario: 300000, aplicaIva: true });
});

it("MGA admite ids cortos con corchetes y deja el criterio de Claude a la vista", async () => {
  const modelo = modeloCoherente();
  modelo.preparacion.riesgos[0].id = "ca1d2389-7765-4a23-8afd-121212121212";
  await guardarModeloMga({
    proyectoId: id,
    modelo,
    actualizadoPor: null,
    version: 0,
    fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null },
  });
  const operaciones = [
    { op: "cambiarRiesgo", id: "[ca1d]", probabilidad: 4, impacto: 5 },
    { op: "agregarNecesidad", bien: "Pupitres", unidad: "Unidad", anios: [2027, 2028] },
    { op: "evaluacion", anioInicio: 2027, horizonteAnios: 7 },
  ];
  expect(await ejecutar("editarModeloMga", { versionEsperada: 1, pedidoExplicito: true, bloque: "preparacion", operaciones })).toMatchObject({
    guardado: true,
    criterios: [expect.stringContaining("probabilidad 4"), expect.stringContaining("2027,2028"), expect.stringContaining("horizonteAnios 7")],
  });
  expect((await obtenerModeloMga(id))?.modelo.preparacion.riesgos[0]).toMatchObject({ probabilidad: 4, impacto: 5 });
  expect((await ultimoCambio()).texto).toContain("Criterio de Claude");
});

it("arma a la primera con la guía, el alcance filtrado, IVA, varios soportes y un plazo propuesto", async () => {
  const soporte = async (nombre: string, frase: string) => {
    await agregarSoporte(nombre, frase);
    return nombre + "|" + frase;
  };
  await soporte("Listado original.xlsx", "Sillas escolares para 306 sedes.");
  await db.insert(alcances).values({
    proyectoId: id,
    revision: 3,
    activos: [
      { codigo: "1", nombre: "Escuela", municipio: "Apía", grupo: null, componentes: [{ nombre: "Sillas", cantidad: 124 }], concepto: null, soporte: null },
    ],
  });
  const referenciaPrecio = await soporte("Muebles.pdf", "Silla escolar a $297.500 IVA incluido.");
  const referenciaFlete = await soporte("Transporte.pdf", "Transporte hasta las sedes por $860.000.");
  const dedicacion = await soporte("Perfil.pdf", "Director de proyecto a tiempo completo.");
  const valorMensual = await soporte("Honorarios.pdf", "Honorarios del director por $4.500.000 mensuales.");
  const factorMultiplicador = await soporte("Factor.pdf", "Factor multiplicador de 1,5.");
  const cantidad = await soporte("Ruta.pdf", "Se requieren 3 visitas.");
  const valorUnitario = await soporte("Viáticos.pdf", "Viáticos por visita de $100.000.");
  const guia = (await ejecutar("leerGuiaPresupuesto")) as { version: number; alcance: string; paraClaude: string };
  expect(guia.alcance).toContain("124");
  for (const campo of ["referenciaFlete", "tiempo completo", "bienDelAlcance", "criterio de Claude", "iva incluido"]) expect(guia.paraClaude).toContain(campo);
  const datos = oferta();
  Object.assign(datos.propuesta.componentes[0].partidas[0], {
    bienDelAlcance: "Sillas",
    cantidad: null,
    referenciaCantidad: null,
    valorUnitario: 297500,
    iva: "incluido",
    referenciaPrecio,
    precioIncluyeEntrega: false,
    flete: 860000,
    referenciaFlete,
  });
  Object.assign(datos.cronograma.actividades[0], { referencia: null });
  const gerencia = {
    integrantes: [
      {
        id: null,
        rol: "Director",
        perfil: "Ingeniero",
        dedicacion: 1,
        valorMensual: 4500000,
        meses: null,
        referencia: null,
        referencias: { dedicacion, valorMensual },
      },
    ],
    factorMultiplicador: 1.5,
    referencias: { factorMultiplicador },
    referencia: null,
    porcentajeAdministracion: null,
    porcentajeUtilidad: null,
    logisticos: { concepto: "Visitas", cantidad: 3, valorUnitario: 100000, referencias: { cantidad, valorUnitario } },
  };
  const resultado = await ejecutar("entregarPresupuesto", { ...datos, versionEsperada: guia.version, propuesta: { ...datos.propuesta, gerencia } });
  expect(resultado).toMatchObject({ guardado: true, criterios: [expect.stringContaining("Criterio de Claude, Instalar")] });
  expect(await partida()).toMatchObject({
    cantidad: 124,
    fuenteCantidad: { origen: "alcance" },
    valorUnitario: 250000,
    aplicaIva: true,
    flete: 860000,
    fuenteFlete: { claudePor: usuario, referencia: expect.stringContaining("Transporte.pdf") },
  });
  const fila = await obtenerPresupuesto(id);
  expect(fila?.cronograma?.actividades[0].fuente).toMatchObject({ origen: "calculado", claudePor: usuario, referencia: "Criterio de Claude" });
  expect(fila?.presupuesto?.gerencia?.integrantes[0]).toMatchObject({ dedicacion: 1, valorMensual: 4500000 });
});

it("rechaza un bruto sin declarar IVA y un flete sin soporte", async () => {
  const cita = await agregarSoporte("Precio.pdf", "Silla a $297.500 IVA incluido.");
  const datos = oferta();
  Object.assign(datos.propuesta.componentes[0].partidas[0], {
    valorUnitario: 297500,
    referenciaPrecio: cita.documento + "|" + cita.fragmento,
    precioIncluyeEntrega: false,
    flete: 860000,
  });
  expect(await entregar(datos)).toMatchObject({ errores: expect.arrayContaining([expect.stringContaining("IVA"), expect.stringContaining("flete")]) });
  expect(await obtenerPresupuesto(id)).toBeNull();
});
