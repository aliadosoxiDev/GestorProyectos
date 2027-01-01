import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { evaluaciones, formatosLlenados, formulaciones, ideaciones, presupuestos, proyectos, requisitos, resultadosRequisito, type Presupuesto } from "@/db/schema";
import { lanzarFormatosDe } from "@/features/formatos/server/lanzar-formatos";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";

const enviar = vi.hoisted(() => vi.fn());
vi.mock("@/inngest/client", async () => {
  const { Inngest } = await import("inngest");
  return { inngest: Object.assign(new Inngest({ id: "prueba" }), { send: enviar }) };
});

import { herramientasMcp } from "./herramientas";

const ORIGEN = "https://app.aliados.test";
let usuarioId: string;

const pedir = (proyecto: string, entrada: object) =>
  herramientasMcp(ORIGEN).find((h) => h.nombre === "pedirAHugo")!.ejecutar({ proyecto, ...entrada }, usuarioId);
const crear = (entrada: object, usuario = usuarioId) =>
  herramientasMcp(ORIGEN).find((h) => h.nombre === "crearProyecto")!.ejecutar(entrada as Record<string, unknown>, usuario);

beforeEach(async () => {
  enviar.mockReset().mockResolvedValue({});
  usuarioId = await crearUsuario();
});

const presupuestoMinimo = (componentes: Presupuesto["componentes"] = []): Presupuesto => ({
  componentes,
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0,
  fuenteContingente: null,
});

describe("pedirAHugo", () => {
  it("evaluar: respeta los motivos de la app, registra al responsable y no lanza dos corridas", async () => {
    const enIdeacion = await crearProyecto({ nombre: "Proyecto Ideación Eval", estado: "ideacion" });
    const rechazo = await pedir(enIdeacion.nombre, { trabajo: "evaluar" });
    expect(rechazo).toMatchObject({
      error: expect.stringContaining("ideación"),
      enlace: `${ORIGEN}/proyectos/${enIdeacion.id}/evaluacion/requisitos`,
    });
    expect(enviar).not.toHaveBeenCalled();

    const listo = await crearProyecto({
      nombre: "Proyecto Estructuración Eval",
      estado: "expediente",
    });
    const primera = await pedir(listo.nombre, { trabajo: "evaluar" });
    expect(primera).toMatchObject({
      lanzado: true,
      trabajo: "evaluar",
      enlace: `${ORIGEN}/proyectos/${listo.id}/evaluacion/requisitos`,
    });
    const filas = await db.select().from(evaluaciones).where(eq(evaluaciones.proyectoId, listo.id));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ estado: "pendiente", iniciadaPor: usuarioId });
    expect(enviar).toHaveBeenCalledTimes(1);

    // Dos llamadas seguidas (y concurrentes) no lanzan otra corrida.
    const segunda = await pedir(listo.nombre, { trabajo: "evaluar" });
    expect(segunda).toMatchObject({ error: expect.stringContaining("ya está evaluando") });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("evaluar: llamadas concurrentes solo crean una evaluación", async () => {
    const proyecto = await crearProyecto({
      nombre: "Proyecto Concurrente Eval",
      estado: "expediente",
    });
    const resultados = await Promise.all([
      pedir(proyecto.nombre, { trabajo: "evaluar" }),
      pedir(proyecto.nombre, { trabajo: "evaluar" }),
    ]);
    expect(resultados.filter((r) => (r as { lanzado?: boolean }).lanzado)).toHaveLength(1);
    expect(resultados.filter((r) => "error" in (r as object))).toHaveLength(1);
    expect(await db.select().from(evaluaciones).where(eq(evaluaciones.proyectoId, proyecto.id))).toHaveLength(1);
  });

  it("armar_presupuesto: respeta los motivos de la app y dos llamadas seguidas no lanzan dos corridas", async () => {
    const enIdeacion = await crearProyecto({ nombre: "Proyecto Ideación Pres", estado: "ideacion" });
    expect(await pedir(enIdeacion.nombre, { trabajo: "armar_presupuesto" })).toMatchObject({
      error: expect.stringContaining("ideación"),
      enlace: `${ORIGEN}/proyectos/${enIdeacion.id}/presupuesto`,
    });
    expect(enviar).not.toHaveBeenCalled();

    const listo = await crearProyecto({ nombre: "Proyecto Estructuración Pres", estado: "expediente" });
    expect(await pedir(listo.nombre, { trabajo: "armar_presupuesto" })).toMatchObject({
      lanzado: true,
      trabajo: "armar_presupuesto",
      enlace: `${ORIGEN}/proyectos/${listo.id}/presupuesto`,
    });
    const [fila] = await db.select().from(presupuestos).where(eq(presupuestos.proyectoId, listo.id));
    expect(fila.estado).toBe("armando");
    expect(enviar).toHaveBeenCalledTimes(1);

    expect(await pedir(listo.nombre, { trabajo: "armar_presupuesto" })).toMatchObject({
      error: expect.stringContaining("ya está armando"),
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("redactar_documento: exige formulación, guarda responsable e indicaciones y no duplica corridas", async () => {
    const enExp = await crearProyecto({ nombre: "Proyecto Expediente Doc", estado: "expediente" });
    expect(await pedir(enExp.nombre, { trabajo: "redactar_documento" })).toMatchObject({
      error: expect.stringContaining("formulación"),
      enlace: `${ORIGEN}/proyectos/${enExp.id}/documento`,
    });
    expect(enviar).not.toHaveBeenCalled();

    const enForm = await crearProyecto({ nombre: "Proyecto Formulación Doc", estado: "en_formulacion" });
    expect(await pedir(enForm.nombre, { trabajo: "redactar_documento", indicaciones: "Enfoque rural" })).toMatchObject({
      lanzado: true,
      trabajo: "redactar_documento",
      enlace: `${ORIGEN}/proyectos/${enForm.id}/documento`,
    });
    const filas = await db.select().from(formulaciones).where(eq(formulaciones.proyectoId, enForm.id));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ estado: "pendiente", iniciadaPor: usuarioId, indicaciones: "Enfoque rural" });
    expect(enviar).toHaveBeenCalledTimes(1);

    expect(await pedir(enForm.nombre, { trabajo: "redactar_documento" })).toMatchObject({
      error: expect.stringContaining("ya está redactando"),
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("llenar_formatos: exige idea aprobada, encola formatos y no lanza dos corridas seguidas", async () => {
    const sinIdea = await crearProyecto({ nombre: "Proyecto Sin Idea Formatos", estado: "ideacion" });
    expect(await pedir(sinIdea.nombre, { trabajo: "llenar_formatos" })).toMatchObject({
      error: expect.stringContaining("aprueba la idea"),
      enlace: `${ORIGEN}/proyectos/${sinIdea.id}/idea/formatos`,
    });
    expect(enviar).not.toHaveBeenCalled();

    const conIdea = await crearProyecto({ nombre: "Proyecto Con Idea Formatos", estado: "expediente" });
    await db.insert(ideaciones).values({ proyectoId: conIdea.id, estado: "aprobada", perfil: perfilBase });

    const res = await pedir(conIdea.nombre, { trabajo: "llenar_formatos" });
    expect(res).toMatchObject({
      lanzado: true,
      trabajo: "llenar_formatos",
      enlace: `${ORIGEN}/proyectos/${conIdea.id}/idea/formatos`,
    });
    const filas = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, conIdea.id));
    expect(filas.length).toBeGreaterThan(0);
    expect(enviar).toHaveBeenCalledTimes(1);

    expect(await pedir(conIdea.nombre, { trabajo: "llenar_formatos" })).toMatchObject({
      error: expect.stringContaining("ya está llenando"),
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("redactar_documento: exige rehacer con indicaciones si hay documento en revisión o aprobado, y avisa cuál quedó rechazado", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Rehacer Doc", estado: "en_formulacion" });
    const [enRevision] = await db
      .insert(formulaciones)
      .values({ proyectoId: proyecto.id, estado: "esperando_revision", iniciadaPor: usuarioId })
      .returning();

    // Sin rehacer no toca el documento en revisión.
    expect(await pedir(proyecto.nombre, { trabajo: "redactar_documento" })).toMatchObject({
      error: expect.stringContaining("rehacer"),
    });
    expect(await pedir(proyecto.nombre, { trabajo: "redactar_documento", rehacer: true })).toMatchObject({
      error: expect.stringContaining("indicaciones"),
    });
    const [sigueIgual] = await db.select().from(formulaciones).where(eq(formulaciones.id, enRevision.id));
    expect(sigueIgual.estado).toBe("esperando_revision");
    expect(enviar).not.toHaveBeenCalled();

    // Con rehacer + indicaciones rechaza el anterior y lo dice en la respuesta.
    const nueva = await pedir(proyecto.nombre, {
      trabajo: "redactar_documento",
      rehacer: true,
      indicaciones: "Ajustar cronograma a 10 meses",
    });
    expect(nueva).toMatchObject({
      lanzado: true,
      documentoRechazadoId: enRevision.id,
      sigue: expect.stringContaining(enRevision.id),
    });
    const [rechazada] = await db.select().from(formulaciones).where(eq(formulaciones.id, enRevision.id));
    expect(rechazada.estado).toBe("rechazada");
  });

  it("armar_presupuesto: si ya hay presupuesto armado exige rehacer en true", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Presupuesto Existente", estado: "expediente" });
    await db.insert(presupuestos).values({
      proyectoId: proyecto.id,
      estado: "listo",
      presupuesto: presupuestoMinimo(),
      cronograma: { actividades: [] },
    });

    expect(await pedir(proyecto.nombre, { trabajo: "armar_presupuesto" })).toMatchObject({
      error: expect.stringContaining("rehacer"),
    });
    expect(enviar).not.toHaveBeenCalled();

    expect(await pedir(proyecto.nombre, { trabajo: "armar_presupuesto", rehacer: true })).toMatchObject({
      lanzado: true,
      trabajo: "armar_presupuesto",
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("evaluar: una evaluación vieja pegada más allá del límite se vence y no bloquea, pero una reciente sí bloquea", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Eval Pegada", estado: "expediente" });
    const haceDosHoras = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const haceDiezMin = new Date(Date.now() - 10 * 60 * 1000);

    const [pegada] = await db
      .insert(evaluaciones)
      .values({ proyectoId: proyecto.id, estado: "en_curso", createdAt: haceDosHoras, updatedAt: haceDosHoras })
      .returning();
    await db
      .insert(evaluaciones)
      .values({ proyectoId: proyecto.id, estado: "aprobada", createdAt: haceDiezMin, updatedAt: haceDiezMin });

    const lanzada = await pedir(proyecto.nombre, { trabajo: "evaluar" });
    expect(lanzada).toMatchObject({ lanzado: true, trabajo: "evaluar" });

    const [pegadaDespues] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, pegada.id));
    expect(pegadaDespues.estado).toBe("fallida");

    // La recién creada (menos de 1h) no se vence y bloquea una segunda corrida.
    expect(await pedir(proyecto.nombre, { trabajo: "evaluar" })).toMatchObject({
      error: expect.stringContaining("ya está evaluando"),
    });
  });

  it("lanzarFormatosDe: sin formatos pendientes el botón conserva el comportamiento de main y solo el conector devuelve error", async () => {
    // En reconstrucción e ideación, los certificados los lleva la sección Certificados y no hay formatos por llenar todavía.
    const proyecto = await crearProyecto({ nombre: "Proyecto Sin Formatos Aplicables", estado: "ideacion" });
    await db.update(proyectos).set({ modalidad: "oxi_reconstruccion", opcion: null }).where(eq(proyectos.id, proyecto.id));
    await db.insert(ideaciones).values({ proyectoId: proyecto.id, estado: "aprobada", perfil: perfilBase });

    const boton = await lanzarFormatosDe({ proyectoId: proyecto.id });
    expect(boton).toEqual({ ok: true, formatos: [] });
    expect(enviar).toHaveBeenCalledTimes(1);

    enviar.mockClear();
    const mcp = await pedir(proyecto.nombre, { trabajo: "llenar_formatos" });
    expect(mcp).toMatchObject({ error: expect.stringContaining("No hay formatos pendientes") });
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe("crearProyecto", () => {
  it("crea el proyecto en ideación, devuelve el enlace al expediente y un reintento no crea otro", async () => {
    const datos = {
      nombre: "Dotación escolar rural en Quibdó",
      descripcion: "Mejoramiento de mobiliario escolar en cinco sedes rurales.",
      departamento: "Chocó",
      municipios: ["Quibdó"],
    };

    const primero = (await crear(datos)) as { creado: boolean; proyectoId: string; enlaceExpediente: string; yaExistia?: boolean };
    expect(primero).toMatchObject({
      creado: true,
      nombre: datos.nombre,
      estado: "ideacion",
      enlaceExpediente: `${ORIGEN}/proyectos/${primero.proyectoId}/expediente`,
    });
    expect(primero.yaExistia).toBeUndefined();

    // Un reintento de la misma persona devuelve el mismo proyecto sin duplicarlo.
    const segundo = (await crear(datos)) as { creado: boolean; proyectoId: string; yaExistia?: boolean };
    expect(segundo).toMatchObject({ creado: true, yaExistia: true, proyectoId: primero.proyectoId });

    const filas = await db.select().from(proyectos).where(eq(proyectos.nombre, datos.nombre));
    expect(filas).toHaveLength(1);
    expect(filas[0].creadoPor).toBe(usuarioId);
  });

  it("reintentos concurrentes solo crean un proyecto", async () => {
    const datos = {
      nombre: "Mejoramiento vial vereda La Esperanza",
      descripcion: "Placa huella de dos kilómetros en zona rural.",
    };
    const [a, b] = (await Promise.all([crear(datos), crear(datos)])) as { proyectoId: string }[];
    expect(a.proyectoId).toBe(b.proyectoId);
    const filas = await db.select().from(proyectos).where(eq(proyectos.nombre, datos.nombre));
    expect(filas).toHaveLength(1);
  });

  it("avisa si ya hay un proyecto parecido por nombre, BPIN o ID MGA y permite confirmar explícitamente", async () => {
    const otroUsuario = await crearUsuario();
    const existente = await crearProyecto({
      nombre: "Construcción de acueducto veredal en Tumaco",
      estado: "ideacion",
    });
    await db
      .update(proyectos)
      .set({ bpin: "2026000012345", idMga: "1987654", creadoPor: otroUsuario })
      .where(eq(proyectos.id, existente.id));

    // Coincidencia por nombre parecido
    const porNombre = await crear({
      nombre: "Construccion acueducto veredal Tumaco",
      descripcion: "Nuevo sistema de agua potable.",
    });
    expect(porNombre).toMatchObject({
      error: expect.stringContaining("parecidos"),
      parecidos: [expect.objectContaining({ nombre: existente.nombre, motivos: expect.arrayContaining(["nombre parecido"]) })],
    });

    // Coincidencia por BPIN
    const porBpin = await crear({
      nombre: "Proyecto totalmente distinto",
      descripcion: "Otra necesidad.",
      bpin: "2026000012345",
    });
    expect(porBpin).toMatchObject({
      error: expect.stringContaining("parecidos"),
      parecidos: [expect.objectContaining({ bpin: "2026000012345", motivos: expect.arrayContaining(["mismo BPIN"]) })],
    });

    // Coincidencia por ID MGA
    const porMga = await crear({
      nombre: "Otro proyecto distinto",
      descripcion: "Otra necesidad.",
      idMga: "1987654",
    });
    expect(porMga).toMatchObject({
      error: expect.stringContaining("parecidos"),
      parecidos: [expect.objectContaining({ idMga: "1987654", motivos: expect.arrayContaining(["mismo ID MGA"]) })],
    });

    // Con crearDeTodosModos en true sí lo crea.
    const forzado = await crear({
      nombre: "Construccion acueducto veredal Tumaco",
      descripcion: "Segunda fase independiente.",
      crearDeTodosModos: true,
    });
    expect(forzado).toMatchObject({ creado: true, nombre: "Construccion acueducto veredal Tumaco" });
  });

  it("rechaza campos inválidos con los errores de crearProyectoSchema", async () => {
    const invalido = await crear({
      nombre: "Proyecto con BPIN malo",
      descripcion: "Descripción válida.",
      bpin: "123",
    });
    expect(invalido).toMatchObject({
      error: expect.stringContaining("inválidos"),
      errores: { bpin: [expect.stringContaining("13 o 14")] },
    });

    const municipioMalo = await crear({
      nombre: "Proyecto con municipio malo",
      descripcion: "Descripción válida.",
      departamento: "Chocó",
      municipios: ["Medellín"],
    });
    expect(municipioMalo).toMatchObject({
      errores: { municipios: [expect.stringContaining("departamento")] },
    });
  });

  it("permite crear un segundo proyecto con igual nombre pero distinto municipio al confirmar con crearDeTodosModos", async () => {
    const primero = (await crear({
      nombre: "Dotación de aulas digitales",
      descripcion: "Aulas para Quibdó.",
      departamento: "Chocó",
      municipios: ["Quibdó"],
    })) as { creado: boolean; proyectoId: string };
    expect(primero.creado).toBe(true);

    const segundo = (await crear({
      nombre: "Dotación de aulas digitales",
      descripcion: "Aulas para Istmina.",
      departamento: "Chocó",
      municipios: ["Istmina"],
      crearDeTodosModos: true,
    })) as { creado: boolean; proyectoId: string; yaExistia?: boolean };
    expect(segundo.creado).toBe(true);
    expect(segundo.yaExistia).toBeUndefined();
    expect(segundo.proyectoId).not.toBe(primero.proyectoId);
  });

  it("dos personas distintas creando el mismo proyecto a la vez no duplican: la segunda recibe aviso de parecidos", async () => {
    const otraPersona = await crearUsuario();
    const datos = {
      nombre: "Parque solar comunitario Bahía Solano",
      descripcion: "Generación fotovoltaica para cabecera municipal.",
    };
    const resultados = await Promise.all([crear(datos, usuarioId), crear(datos, otraPersona)]);
    expect(resultados.filter((r) => (r as { creado?: boolean }).creado)).toHaveLength(1);
    expect(resultados.filter((r) => "parecidos" in (r as object))).toHaveLength(1);
    const filas = await db.select().from(proyectos).where(eq(proyectos.nombre, datos.nombre));
    expect(filas).toHaveLength(1);
  });

  it("prioriza coincidencias de BPIN e ID MGA aunque haya más de ocho nombres parecidos y no da falsas alarmas genéricas", async () => {
    const otroUsuario = await crearUsuario();
    // 9 nombres parecidos + 1 con nombre distinto pero mismo BPIN.
    for (let i = 1; i <= 9; i++) {
      await crearProyecto({ nombre: `Planta potabilizadora vereda Norte ${i}`, estado: "ideacion" });
    }
    const porBpin = await crearProyecto({ nombre: "Proyecto con otro nombre completamente distinto", estado: "ideacion" });
    await db.update(proyectos).set({ bpin: "2027000099999", creadoPor: otroUsuario }).where(eq(proyectos.id, porBpin.id));

    const aviso = (await crear({
      nombre: "Planta potabilizadora vereda Norte 10",
      descripcion: "Planta de agua potable.",
      bpin: "2027000099999",
    })) as { parecidos: { bpin: string | null; motivos: string[] }[] };
    expect(aviso.parecidos[0]).toMatchObject({ bpin: "2027000099999", motivos: ["mismo BPIN"] });

    // Falsas alarmas: dos proyectos distintos que solo comparten palabras genéricas y departamento.
    await crearProyecto({ nombre: "Construcción de puente peatonal en el municipio de Istmina Chocó", estado: "ideacion" });
    const distinto = await crear({
      nombre: "Construcción de alcantarillado en el municipio de Tadó Chocó",
      descripcion: "Red de alcantarillado sanitario.",
    });
    expect(distinto).toMatchObject({ creado: true });
  });
});

describe("queFalta por MCP", () => {
  const consultarQueFalta = (proyecto: string) =>
    herramientasMcp(ORIGEN).find((h) => h.nombre === "queFalta")!.ejecutar({ proyecto }, usuarioId);

  it("termina con siguientePaso, quién puede hacerlo y el enlace de la carpeta", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto QueFalta Nuevo", estado: "ideacion" });

    const sinIdea = await consultarQueFalta(proyecto.nombre);
    expect(sinIdea).toMatchObject({
      siguientePaso: {
        que: "Idea aprobada",
        quien: "Claude o Hugo",
        enlace: `${ORIGEN}/proyectos/${proyecto.id}/idea/ficha`,
      },
    });

    await db.insert(ideaciones).values({
      proyectoId: proyecto.id,
      estado: "esperando_revision",
      perfil: perfilBase,
      validacion: { pasa: true, resumen: "Ok", observaciones: [] },
    });

    const porAprobar = await consultarQueFalta(proyecto.nombre);
    expect(porAprobar).toMatchObject({
      siguientePaso: {
        que: "Idea aprobada",
        quien: "persona en la app",
        enlace: `${ORIGEN}/proyectos/${proyecto.id}/idea/ficha`,
      },
    });
  });

  it("cuando Hugo está trabajando indica esperar y si falta un requisito de tercero señala persona en la app", async () => {
    const proyecto = await crearProyecto({
      nombre: "Proyecto QueFalta Declarativo",
      estado: "expediente",
      opcion: "convenio",
      lineaInversion: "educacion",
      departamento: "Chocó",
      municipios: ["Istmina"],
    });
    await db.update(proyectos).set({ modalidad: "oxi_tradicional" }).where(eq(proyectos.id, proyecto.id));
    await db.insert(ideaciones).values({ proyectoId: proyecto.id, estado: "aprobada", perfil: perfilBase });
    await crearDocumentoConVersion(proyecto.id, "soporte.pdf");
    await db.insert(presupuestos).values({ proyectoId: proyecto.id, estado: "armando" });

    // Mientras Hugo arma el presupuesto, el siguiente paso es esperar (no volver a lanzarlo).
    const armando = await consultarQueFalta(proyecto.nombre);
    expect(armando).toMatchObject({
      siguientePaso: {
        quien: "esperar",
        enlace: `${ORIGEN}/proyectos/${proyecto.id}/presupuesto`,
      },
    });

    // Con presupuesto listo y un requisito obligatorio de tercero incumplido, señala persona en la app (no Hugo).
    await db
      .update(presupuestos)
      .set({
        estado: "listo",
        presupuesto: presupuestoMinimo([
          {
            id: "c1",
            nombre: "Dotación",
            partidas: [
              {
                id: "p1",
                concepto: "Escritorios",
                unidad: "und",
                valorUnitario: 100000,
                aplicaIva: false,
                flete: 0,
                cantidad: 10,
                cantidadEstimada: false,
                fuentePrecio: { origen: "expediente", referencia: "Cotización", fecha: "2027-01-01" },
                fuenteCantidad: { origen: "expediente", referencia: "Anexo", fecha: "2027-01-01" },
              },
            ],
          },
        ]),
        cronograma: {
          actividades: [
            {
              id: "a1",
              etapa: "ejecucion",
              nombre: "Compra",
              responsable: "Contratista",
              inicio: 0,
              semanas: 12,
              componenteId: "c1",
              fuente: { origen: "expediente", referencia: "Cronograma", fecha: "2027-01-01" },
            },
          ],
        },
      })
      .where(eq(presupuestos.proyectoId, proyecto.id));

    const [req] = await db
      .insert(requisitos)
      .values({
        modalidad: "oxi_tradicional",
        opcion: "convenio",
        fase: "factibilidad",
        codigo: "TER-01",
        nombre: "Certificado de entidad externa",
        descripcion: "Requisito expedido por tercero.",
        categoria: "General",
        documento: "mga",
        obligatorio: true,
        verificaCon: "tercero",
        responsable: "Ministerio",
      })
      .returning();
    const [ev] = await db
      .insert(evaluaciones)
      .values({ proyectoId: proyecto.id, estado: "aprobada" })
      .returning();
    await db.insert(resultadosRequisito).values({
      evaluacionId: ev.id,
      requisitoId: req.id,
      codigo: "TER-01",
      nombre: "Certificado de entidad externa",
      obligatorio: true,
      veredicto: "no_cumple",
      justificacion: "Falta certificado expedido por tercero.",
    });

    const porTercero = await consultarQueFalta(proyecto.nombre);
    expect(porTercero).toMatchObject({
      siguientePaso: {
        quien: "persona en la app",
        enlace: `${ORIGEN}/proyectos/${proyecto.id}/evaluacion/requisitos`,
      },
    });
  });
});
