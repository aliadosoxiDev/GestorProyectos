"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { z } from "zod";
import { AlertTriangle, Building2, Check, EyeIcon, FileCheck2, Info, Sparkles } from "lucide-react";
import { OrbeOxia } from "@/components/orbe-oxia";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, TipoIntervencion } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Step, Stepper } from "@/components/ui/stepper";
import { olvidarRutaActual } from "@/components/layout/volver";
import { actualizarProyecto, adjuntarBorrador, crearProyecto } from "../actions";
import type { DocumentoVisor } from "../types";
import { IconoDocumento } from "./icono-documento";
import { LectorExpediente, type ArchivoLeido, type Propuesta } from "./lector-expediente";
import { QuitarDocumento } from "./quitar-documento";
import { SubirDocumentos } from "./subir-documentos";
import { SelectorMunicipios } from "./selector-municipios";
import { VisorDocumentoModal } from "./visor-documento-modal";
import { entidadesDe, municipiosDe, NOMBRES_DEPARTAMENTOS, textoMunicipios } from "../divipola";
import { buscarOpcion, claveComparacion, type CampoLectura, type ValorLectura } from "../lectura-expediente";
import { claveCatalogo, type ClaveCatalogo } from "../catalogo";
import { avisoFase, FASES, FASES_PROYECTO } from "../fases";
import { entidadNacionalCompetente, lineaPorNombre, lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "../lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "../modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "../opciones-vinculacion";
import { camposProyectoSchema, crearProyectoSchema, tipologiaValida } from "../schemas";
import { nombreTipologia, TIPOLOGIAS, tipologiaPorNombre, tipologiasDe, type Tipologia } from "../tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "../tipos-intervencion";
import { formatoTamano } from "@/lib/formato";

/**
 * Alta de un proyecto en cuatro pasos. La acción de evaluar llega como prop
 * desde la página para no acoplar `proyectos` con `evaluaciones` (que ya
 * depende de `proyectos`).
 *
 * El proyecto se crea al cerrar el paso 2: el expediente necesita su id para
 * subir archivos. Si después se vuelve atrás, el paso 2 guarda los cambios
 * sobre ese mismo proyecto en lugar de crear otro.
 *
 * Antes de crearlo se puede subir el expediente para que Hugo llene los
 * campos (ver `LectorExpediente`). Hugo solo escribe en campos vacíos o que
 * él mismo llenó; si encuentra otro valor para uno que llenó la persona, lo
 * propone sin aplicarlo. Al crear el proyecto esos archivos pasan a su
 * expediente.
 */

/** Modalidad, opción, fase, línea, tipo de intervención y tipología empiezan vacíos: el esquema los exige al validar. */
type Datos = Omit<z.input<typeof crearProyectoSchema>, "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia" | "municipios"> & {
  municipios: string[];
  modalidad: Modalidad | "";
  opcion: OpcionVinculacion | "";
  fase: FaseProyecto | "";
  lineaInversion: LineaInversion | "";
  tipoIntervencion: TipoIntervencion | "";
  tipologia: Tipologia | "";
};
type Campo = keyof Datos;
type Errores = Partial<Record<string, string[]>>;

const PASO_DATOS = camposProyectoSchema
  .pick({
    nombre: true,
    bpin: true,
    modalidad: true,
    opcion: true,
    fase: true,
    lineaInversion: true,
    tipoIntervencion: true,
    tipologia: true,
    descripcion: true,
  })
  .refine((d) => tipologiaValida(d.lineaInversion, d.tipologia), { path: ["tipologia"], message: "Elige la tipología de la línea" });
/** Campos obligatorios del paso 1 y paso 2 para medir el progreso en el resumen. */
const CAMPOS_OBLIGATORIOS: Exclude<Campo, "municipios">[] = ["modalidad", "opcion", "fase", "lineaInversion", "tipoIntervencion", "nombre", "entidad"];
/** Opción para una entidad que no sale de la ubicación (nacional, resguardo...). */
const OTRA_ENTIDAD = "Otra entidad";
const PASO_EXPEDIENTE = 3;
const MAX_DESCRIPCION = 5000;

/** Cómo se nombra cada campo en las propuestas de Hugo. */
const ETIQUETAS_LECTURA: Record<CampoLectura, string> = {
  nombre: "Nombre",
  bpin: "BPIN",
  descripcion: "Descripción",
  departamento: "Departamento",
  municipios: "Municipios",
  entidad: "Entidad beneficiaria",
  contribuyente: "Contribuyente",
  modalidad: "Modalidad",
  opcion: "Opción de vinculación",
  fase: "Fase",
  lineaInversion: "Línea de inversión",
  tipoIntervencion: "Tipo de intervención",
  tipologia: "Tipología",
};

/** El valor de un campo como se lee en pantalla. */
function textoValor(campo: CampoLectura, valor: ValorLectura): string {
  if (Array.isArray(valor)) return valor.join(", ");
  switch (campo) {
    case "modalidad":
      return MODALIDADES_PROYECTO[valor as Modalidad]?.nombre ?? valor;
    case "opcion":
      return OPCIONES_VINCULACION[valor as OpcionVinculacion]?.nombre ?? valor;
    case "fase":
      return FASES_PROYECTO[valor as FaseProyecto]?.nombre ?? valor;
    case "lineaInversion":
      return NOMBRES_LINEA_INVERSION[valor as LineaInversion] ?? valor;
    case "tipoIntervencion":
      return TIPOS_INTERVENCION[valor as TipoIntervencion]?.nombre ?? valor;
    case "tipologia":
      return nombreTipologia(valor) ?? valor;
    default:
      return valor;
  }
}

const estaVacio = (valor: string | string[] | null | undefined) => (Array.isArray(valor) ? valor.length === 0 : !valor?.trim());

function mismoValor(actual: string | string[] | null | undefined, nuevo: ValorLectura) {
  if (Array.isArray(actual) || Array.isArray(nuevo)) return JSON.stringify(actual) === JSON.stringify(nuevo);
  return claveComparacion(actual ?? "") === claveComparacion(nuevo);
}

/**
 * Pone en el formulario un valor que encontró Hugo con las mismas reglas que
 * si lo eligiera la persona: la línea debe admitirla la modalidad y la opción,
 * los municipios deben ser del departamento y la entidad se elige de la
 * ubicación si coincide. Null si el valor no cabe en lo que ya hay.
 */
function conValorDeHugo(
  d: Datos,
  otraEntidad: boolean,
  campo: CampoLectura,
  valor: ValorLectura,
): { datos: Datos; otraEntidad: boolean } | null {
  const admitida = (n: Datos) =>
    !n.lineaInversion || !n.modalidad || !n.opcion || lineasAdmitidas(n.modalidad, n.opcion).includes(n.lineaInversion);
  const conEntidadVigente = (n: Datos) =>
    otraEntidad || !n.entidad || entidadesDe(n.departamento, n.municipios).includes(n.entidad) ? n : { ...n, entidad: "" };

  switch (campo) {
    case "modalidad":
    case "opcion": {
      const nuevo = { ...d, [campo]: valor } as Datos;
      return { datos: conTipologiaVigente(admitida(nuevo) ? nuevo : { ...nuevo, lineaInversion: "" }), otraEntidad };
    }
    case "lineaInversion": {
      const nuevo = conTipologiaVigente({ ...d, lineaInversion: valor as LineaInversion });
      return admitida(nuevo) ? { datos: nuevo, otraEntidad } : null;
    }
    case "tipologia":
      return (tipologiasDe(d.lineaInversion || null) as string[]).includes(valor as string)
        ? { datos: { ...d, tipologia: valor as Tipologia }, otraEntidad }
        : null;
    case "departamento": {
      if (typeof valor !== "string") return null;
      const municipios = d.municipios.filter((m) => municipiosDe(valor).includes(m));
      return { datos: conEntidadVigente({ ...d, departamento: valor, municipios }), otraEntidad };
    }
    case "municipios": {
      if (!Array.isArray(valor)) return null;
      const posibles = municipiosDe(d.departamento);
      const municipios = valor.filter((m) => posibles.includes(m));
      return municipios.length > 0 ? { datos: conEntidadVigente({ ...d, municipios }), otraEntidad } : null;
    }
    case "entidad": {
      if (typeof valor !== "string") return null;
      const deUbicacion = buscarOpcion(entidadesDe(d.departamento, d.municipios), valor);
      return { datos: { ...d, entidad: deUbicacion ?? valor }, otraEntidad: !deUbicacion };
    }
    default:
      return typeof valor === "string" ? { datos: { ...d, [campo]: valor }, otraEntidad } : null;
  }
}

/** Suelta la tipología si no es de la línea elegida. */
function conTipologiaVigente(d: Datos): Datos {
  return d.tipologia && !tipologiasDe(d.lineaInversion || null).includes(d.tipologia) ? { ...d, tipologia: "" } : d;
}

const VACIO: Datos = {
  nombre: "",
  bpin: "",
  entidad: "",
  contribuyente: "",
  departamento: "",
  municipios: [],
  descripcion: "",
  modalidad: "",
  opcion: "",
  fase: "",
  lineaInversion: "",
  tipoIntervencion: "",
  tipologia: "",
};

/** `requisitos` trae el panel de cada catálogo (modalidad, opción y fase), cargado en el servidor. */
export function AsistenteProyecto({
  requisitos,
  evaluarProyecto,
}: {
  requisitos: Record<ClaveCatalogo, ReactNode>;
  evaluarProyecto: (proyectoId: string) => Promise<unknown>;
}) {
  const router = useRouter();
  const contenedorRef = useRef<HTMLDivElement>(null);
  const [paso, setPaso] = useState(1);
  const [datos, setDatos] = useState(VACIO);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [avisoLinea, setAvisoLinea] = useState<string | null>(null);
  const [avisoEntidad, setAvisoEntidad] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(null);
  /** Datos tal como quedaron en la BD, para no guardar si nada cambió. */
  const [guardados, setGuardados] = useState<Datos | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoVisor[]>([]);
  const [pendiente, iniciar] = useTransition();
  /** La entidad se escribe a mano en lugar de elegirse de la ubicación. */
  const [otraEntidad, setOtraEntidad] = useState(false);
  /** Archivos que leyó Hugo y que pasan al expediente al crear el proyecto. */
  const [archivosHugo, setArchivosHugo] = useState<ArchivoLeido[]>([]);
  const [leyendoHugo, setLeyendoHugo] = useState(false);
  /** Campos que llenó Hugo y que nadie ha tocado, con la fuente de donde los sacó. */
  const [marcas, setMarcas] = useState<Partial<Record<CampoLectura, string>>>({});
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  // Los campos de Hugo llegan varios entre dos renders: estas copias tienen
  // siempre el último valor para decidir si se llena o se propone.
  const datosRef = useRef(datos);
  const otraEntidadRef = useRef(otraEntidad);
  const marcasRef = useRef(marcas);
  useEffect(() => {
    datosRef.current = datos;
    otraEntidadRef.current = otraEntidad;
    marcasRef.current = marcas;
  }, [datos, otraEntidad, marcas]);

  const hayCambios = !guardados || JSON.stringify(guardados) !== JSON.stringify(datos);
  const tieneBorradorLocal =
    !proyectoId && (archivosHugo.length > 0 || datos.municipios.length > 0 || Object.values(datos).some((v) => typeof v === "string" && v.trim().length > 0));
  const entidadNacional =
    datos.modalidad && datos.lineaInversion ? entidadNacionalCompetente(datos.modalidad, datos.lineaInversion) : undefined;

  useEffect(() => {
    if (!tieneBorradorLocal) return;
    const confirmarSalida = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", confirmarSalida);
    return () => window.removeEventListener("beforeunload", confirmarSalida);
  }, [tieneBorradorLocal]);

  /** Quita el error de los campos tocados: ya no describe lo que hay escrito. */
  const limpiarErrores = (...campos: Campo[]) =>
    setErrores((e) => (campos.some((c) => e[c]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k as Campo))) : e));

  /** Lo que toca la persona deja de ser de Hugo, y las marcas de campos que quedaron vacíos sobran. */
  function quitarMarcas(campos: Campo[], datosNuevos?: Datos) {
    setMarcas((actuales) => {
      const quedan = Object.fromEntries(
        Object.entries(actuales).filter(
          ([c]) => !campos.includes(c as Campo) && !(datosNuevos && estaVacio(datosNuevos[c as CampoLectura])),
        ),
      );
      return Object.keys(quedan).length === Object.keys(actuales).length ? actuales : quedan;
    });
  }

  /** Aplica un valor de Hugo y lo marca con su fuente. */
  function ponerDeHugo(campo: CampoLectura, valor: ValorLectura, fuente: string | null): boolean {
    const r = conValorDeHugo(datosRef.current, otraEntidadRef.current, campo, valor);
    if (!r) return false;
    datosRef.current = r.datos;
    otraEntidadRef.current = r.otraEntidad;
    setDatos(r.datos);
    setOtraEntidad(r.otraEntidad);
    marcasRef.current = { ...marcasRef.current, [campo]: fuente ?? "" };
    setMarcas(marcasRef.current);
    quitarMarcas([], r.datos);
    limpiarErrores(campo);
    if (campo === "lineaInversion" || campo === "modalidad" || campo === "opcion") setAvisoLinea(null);
    if (campo === "entidad" || campo === "departamento" || campo === "municipios") setAvisoEntidad(null);
    return true;
  }

  /**
   * Un campo que encontró Hugo: lo llena si está vacío o si lo había llenado
   * él. Si la persona ya escribió otra cosa, queda como propuesta.
   */
  function recibirDeHugo(campo: CampoLectura, valor: ValorLectura, fuente: string | null): boolean {
    const actual = datosRef.current[campo];
    if (estaVacio(actual) || campo in marcasRef.current) return ponerDeHugo(campo, valor, fuente);
    if (mismoValor(actual, valor) || !conValorDeHugo(datosRef.current, otraEntidadRef.current, campo, valor)) return false;
    const propuesta = { campo, etiqueta: ETIQUETAS_LECTURA[campo], texto: textoValor(campo, valor), valor, fuente };
    setPropuestas((lista) => [...lista.filter((p) => p.campo !== campo), propuesta]);
    return false;
  }

  const cambiar = (campo: Campo) => (valor: string) => {
    setDatos((d) => conTipologiaVigente({ ...d, [campo]: valor }));
    quitarMarcas([campo]);
    limpiarErrores(campo);
    if (campo === "lineaInversion") setAvisoLinea(null);
    if (campo === "entidad") setAvisoEntidad(null);
  };

  /** Cambia la modalidad o la opción y suelta la línea de inversión si ya no la admiten. */
  function cambiarAdmision(cambio: { modalidad: Modalidad } | { opcion: OpcionVinculacion }) {
    const nuevo = { ...datos, ...cambio };
    const admitida =
      !nuevo.lineaInversion || !nuevo.modalidad || !nuevo.opcion || lineasAdmitidas(nuevo.modalidad, nuevo.opcion).includes(nuevo.lineaInversion);
    setDatos(conTipologiaVigente(admitida ? nuevo : { ...nuevo, lineaInversion: "" }));
    setAvisoLinea(admitida ? null : "Se limpió la línea anterior porque no aplica a esta modalidad y opción.");
    quitarMarcas(Object.keys(cambio) as Campo[], admitida ? nuevo : { ...nuevo, lineaInversion: "" });
    limpiarErrores(...(Object.keys(cambio) as Campo[]));
  }

  /** Cambia la ubicación y suelta la entidad elegida si ya no corresponde a ella. */
  function cambiarUbicacion(cambio: Pick<Datos, "departamento" | "municipios">) {
    const nuevo = { ...datos, ...cambio };
    const vigente = !datos.entidad || otraEntidad || entidadesDe(nuevo.departamento, nuevo.municipios).includes(datos.entidad);
    setDatos(vigente ? nuevo : { ...nuevo, entidad: "" });
    setAvisoEntidad(vigente ? null : "Se limpió la entidad anterior porque no corresponde a la nueva ubicación.");
    quitarMarcas(["departamento", "municipios"], vigente ? nuevo : { ...nuevo, entidad: "" });
    limpiarErrores("departamento", "municipios");
  }

  function elegirEntidad(valor: string) {
    const otra = valor === OTRA_ENTIDAD;
    setOtraEntidad(otra);
    setAvisoEntidad(null);
    cambiar("entidad")(otra ? "" : valor);
  }

  function enfocarPrimerError() {
    requestAnimationFrame(() => {
      const invalido = contenedorRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalido) return;
      invalido.scrollIntoView({ behavior: "smooth", block: "center" });
      const objetivo = invalido.getAttribute("role") === "radiogroup" ? invalido.querySelector<HTMLElement>("input") : invalido;
      objetivo?.focus({ preventScroll: true });
    });
  }

  const validar = (esquema: z.ZodType) => {
    const r = esquema.safeParse(datos);
    if (r.success) {
      setErrores({});
      return true;
    }
    setErrores(z.flattenError(r.error).fieldErrors);
    enfocarPrimerError();
    return false;
  };

  function avanzar(e: MouseEvent<HTMLButtonElement>) {
    // El Stepper avanza solo si no se cancela el evento. Aquí siempre se
    // cancela y el paso se mueve a mano, después de validar o guardar.
    e.preventDefault();
    setErrorGeneral(null);

    if (paso === 1) {
      if (validar(PASO_DATOS)) setPaso(2);
      return;
    }
    if (paso === 2) {
      if (!proyectoId && leyendoHugo) {
        setErrorGeneral("Espera a que Hugo termine de leer el expediente para crear el proyecto.");
        return;
      }
      if (!validar(crearProyectoSchema)) return;
      if (!hayCambios) {
        setPaso(PASO_EXPEDIENTE);
        return;
      }
      iniciar(async () => {
        try {
          // Ya pasó `crearProyectoSchema`: modalidad, opción, fase y línea no están vacías.
          const entrada = datos as z.input<typeof crearProyectoSchema>;
          const r = proyectoId ? await actualizarProyecto(proyectoId, entrada) : await crearProyecto(entrada);
          if ("errores" in r) {
            setErrores(r.errores);
            if (Object.keys(PASO_DATOS.shape).some((c) => r.errores[c])) setPaso(1);
            enfocarPrimerError();
            return;
          }
          setProyectoId(r.id);
          setGuardados(datos);
          if (archivosHugo.length > 0) await pasarAlExpediente(r.id);
          setPaso(PASO_EXPEDIENTE);
        } catch {
          setErrorGeneral("No se pudo guardar el proyecto. Intenta de nuevo.");
        }
      });
      return;
    }
    if (paso === 3) {
      setPaso(4);
      return;
    }
    if (!proyectoId) return;
    // Se reemplaza el formulario: al volver desde el proyecto ya creado se
    // llega al tablero y no a un asistente terminado.
    const irAlProyecto = () => {
      olvidarRutaActual("/proyectos/nuevo");
      router.replace(`/proyectos/${proyectoId}`);
    };
    if (documentos.length === 0) {
      irAlProyecto();
      return;
    }
    iniciar(async () => {
      try {
        await evaluarProyecto(proyectoId);
        irAlProyecto();
      } catch {
        setErrorGeneral("No se pudo iniciar la evaluación. Puedes lanzarla desde el proyecto.");
      }
    });
  }

  /** Los archivos que leyó Hugo pasan al expediente del proyecto recién creado. */
  async function pasarAlExpediente(id: string) {
    const archivos = archivosHugo;
    setArchivosHugo([]);
    try {
      const { documentos: adjuntos, fallidos } = await adjuntarBorrador({ proyectoId: id, archivos });
      setDocumentos((lista) => [...lista, ...adjuntos]);
      if (fallidos.length > 0) setErrorGeneral(`No se pudieron pasar al expediente: ${fallidos.join(", ")}. Súbelos de nuevo.`);
    } catch {
      setErrorGeneral("El proyecto se creó, pero los archivos que leyó Hugo no pasaron al expediente. Súbelos de nuevo.");
    }
  }

  const textoPaso2 = proyectoId
    ? pendiente ? "Guardando…" : "Guardar cambios"
    : pendiente ? "Creando…" : "Crear proyecto";
  const textoSiguiente = paso === 2 ? textoPaso2 : "Continuar";
  const textoFinal = pendiente ? "Enviando…" : documentos.length > 0 ? "Evaluar completitud" : "Ir al proyecto";
  const longitudDescripcion = (datos.descripcion ?? "").length;

  return (
    <div ref={contenedorRef} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3">
        {!proyectoId && (
          <LectorExpediente
            archivos={archivosHugo}
            onArchivos={setArchivosHugo}
            onLeyendo={setLeyendoHugo}
            onInicio={() => setPropuestas([])}
            onCampo={recibirDeHugo}
            propuestas={propuestas}
            onUsarPropuesta={(p) => {
              ponerDeHugo(p.campo, p.valor, p.fuente);
              setPropuestas((lista) => lista.filter((x) => x.campo !== p.campo));
            }}
            onDescartarPropuesta={(p) => setPropuestas((lista) => lista.filter((x) => x.campo !== p.campo))}
          />
        )}
        {proyectoId && hayCambios && paso < PASO_EXPEDIENTE && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <Info size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              Tienes cambios sin guardar. Pulsa <span className="font-medium">Guardar cambios</span> en Ubicación para actualizar el proyecto y volver al expediente.
            </p>
          </div>
        )}

        <Stepper
          step={paso}
          onStepChange={setPaso}
          linear
          // Del expediente en adelante solo con el proyecto creado y sin cambios
          // pendientes: esos se guardan con el botón del paso 2.
          canSelectStep={(n) => n < PASO_EXPEDIENTE || (Boolean(proyectoId) && !hayCambios)}
          width="100%"
          radius={16}
          nextButtonText={textoSiguiente}
          completeButtonText={textoFinal}
          nextButtonProps={{ onClick: avanzar, disabled: pendiente }}
          backButtonProps={{ disabled: pendiente }}
        >
          <Step title="Datos">
            <div className="space-y-6">
              <section className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">1. Clasificación normativa</h2>
                  <p className="text-xs text-muted-foreground">Define los requisitos del expediente y la normativa con la que se evalúa.</p>
                </div>

                <CampoTarjetas
                  nombre="modalidad"
                  etiqueta="Modalidad"
                  opciones={MODALIDADES.map((m) => ({ valor: m, ...MODALIDADES_PROYECTO[m] }))}
                  valor={datos.modalidad}
                  onCambio={(modalidad) => cambiarAdmision({ modalidad })}
                  errores={errores.modalidad}
                  marca={marcas.modalidad}
                  className="sm:grid-cols-2"
                />

                <CampoTarjetas
                  nombre="opcion"
                  etiqueta="Opción de vinculación"
                  opciones={OPCIONES.map((o) => ({ valor: o, ...OPCIONES_VINCULACION[o] }))}
                  valor={datos.opcion}
                  onCambio={(opcion) => cambiarAdmision({ opcion })}
                  errores={errores.opcion}
                  marca={marcas.opcion}
                  className="sm:grid-cols-2"
                />

                <CampoTarjetas
                  nombre="fase"
                  etiqueta="Fase"
                  opciones={FASES.map((f) => ({ valor: f, ...FASES_PROYECTO[f] }))}
                  valor={datos.fase}
                  onCambio={cambiar("fase")}
                  errores={errores.fase}
                  marca={marcas.fase}
                  className="sm:grid-cols-2"
                />

                <div className="space-y-2">
                  <CampoSeleccion
                    id="lineaInversion"
                    etiqueta="Línea de inversión"
                    placeholder={datos.modalidad && datos.opcion ? "Elige la línea de inversión" : "Elige primero la modalidad y la opción"}
                    opciones={datos.modalidad && datos.opcion ? lineasAdmitidas(datos.modalidad, datos.opcion).map((l) => NOMBRES_LINEA_INVERSION[l]) : []}
                    valor={datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : ""}
                    onCambio={(v) => cambiar("lineaInversion")(lineaPorNombre(v) ?? "")}
                    errores={errores.lineaInversion}
                    marca={marcas.lineaInversion}
                    deshabilitado={!datos.modalidad || !datos.opcion}
                  />
                  {avisoLinea && (
                    <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                      <Info size={13} className="shrink-0" />
                      {avisoLinea}
                    </p>
                  )}
                  {entidadNacional && (
                    <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
                      <Building2 size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
                      <span>
                        Entidad nacional competente: <span className="font-medium text-slate-900 dark:text-slate-100">{entidadNacional}</span>
                      </span>
                    </p>
                  )}
                </div>

                <CampoTarjetas
                  nombre="tipoIntervencion"
                  etiqueta="Tipo de intervención"
                  opciones={TIPOS.map((t) => ({ valor: t, ...TIPOS_INTERVENCION[t] }))}
                  valor={datos.tipoIntervencion}
                  onCambio={cambiar("tipoIntervencion")}
                  errores={errores.tipoIntervencion}
                  marca={marcas.tipoIntervencion}
                  className="sm:grid-cols-3"
                />

                {tipologiasDe(datos.lineaInversion || null).length > 0 && (
                  <div className="space-y-1">
                    <CampoSeleccion
                      id="tipologia"
                      etiqueta="Tipología del Anexo 1"
                      placeholder="Elige la tipología"
                      opciones={tipologiasDe(datos.lineaInversion || null).map((t) => TIPOLOGIAS[t].nombre)}
                      valor={datos.tipologia ? TIPOLOGIAS[datos.tipologia].nombre : ""}
                      onCambio={(v) => cambiar("tipologia")(tipologiaPorNombre(v) ?? "")}
                      errores={errores.tipologia}
                      marca={marcas.tipologia}
                    />
                    <p className="text-xs text-muted-foreground">
                      {datos.tipologia
                        ? TIPOLOGIAS[datos.tipologia].descripcion
                        : "Cada tipología tiene sus propios requisitos sectoriales en el Anexo 1."}
                    </p>
                  </div>
                )}

                <AvisoFase aviso={avisoFase(datos)} onFactibilidad={() => cambiar("fase")("factibilidad")} />
              </section>

              <section className="space-y-4 border-t border-border/70 pt-5">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Identificación del proyecto</h2>
                  <p className="text-xs text-muted-foreground">Nombre y contexto general para reconocerlo en el tablero.</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                  <CampoTexto
                    id="nombre"
                    etiqueta="Nombre tentativo del proyecto"
                    placeholder="Ej. Dotación de mobiliario escolar para sedes educativas rurales de Tumaco"
                    ayuda="La MGA asigna el nombre definitivo al registrar los objetivos. Lo actualizas con el BPIN en Datos de registro."
                    valor={datos.nombre}
                    onCambio={cambiar("nombre")}
                    errores={errores.nombre}
                    marca={marcas.nombre}
                  />
                  <CampoTexto
                    id="bpin"
                    etiqueta="Código BPIN (opcional)"
                    placeholder="Solo números"
                    inputMode="numeric"
                    maxLength={20}
                    valor={datos.bpin}
                    onCambio={cambiar("bpin")}
                    errores={errores.bpin}
                    marca={marcas.bpin}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="descripcion" className="text-sm font-medium">
                      Descripción (opcional)
                    </label>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {longitudDescripcion} / {MAX_DESCRIPCION}
                    </span>
                  </div>
                  <textarea
                    id="descripcion"
                    rows={4}
                    maxLength={MAX_DESCRIPCION}
                    placeholder="Ej. Alcance general, población beneficiaria o necesidad que atiende el proyecto"
                    value={datos.descripcion}
                    onChange={(e) => cambiar("descripcion")(e.target.value)}
                    className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                  />
                  <MarcaHugo fuente={marcas.descripcion} />
                </div>
              </section>
            </div>
          </Step>

          <Step title="Ubicación">
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Territorio y beneficiario</h2>
                <p className="text-xs text-muted-foreground">
                  El proyecto lo presenta el contribuyente con Aliados Oxi. Aquí va el territorio que cubre y la entidad territorial que se beneficia.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoSeleccion
                  id="departamento"
                  etiqueta="Departamento (opcional)"
                  placeholder="Elige un departamento"
                  opciones={NOMBRES_DEPARTAMENTOS}
                  valor={datos.departamento}
                  // Los municipios dependen del departamento: al cambiarlo se limpian.
                  onCambio={(v) => v !== datos.departamento && cambiarUbicacion({ departamento: v, municipios: [] })}
                  errores={errores.departamento}
                  marca={marcas.departamento}
                />
                <div className="space-y-1">
                  <label htmlFor="municipios" className="text-sm font-medium">
                    Municipios (opcional)
                  </label>
                  <SelectorMunicipios
                    id="municipios"
                    placeholder={datos.departamento ? "Elige uno o varios" : "Elige primero el departamento"}
                    opciones={municipiosDe(datos.departamento)}
                    valor={datos.municipios}
                    onCambio={(municipios) => cambiarUbicacion({ departamento: datos.departamento, municipios })}
                    errores={errores.municipios}
                    deshabilitado={!datos.departamento}
                  />
                  <MarcaHugo fuente={marcas.municipios} />
                </div>
              </div>
              <div className="space-y-2">
                <CampoSeleccion
                  id="entidad"
                  etiqueta="Entidad territorial beneficiaria"
                  placeholder={datos.departamento ? "Elige la entidad" : "Elige primero el departamento o elige Otra entidad"}
                  opciones={[...entidadesDe(datos.departamento, datos.municipios), OTRA_ENTIDAD]}
                  valor={otraEntidad ? OTRA_ENTIDAD : datos.entidad}
                  onCambio={elegirEntidad}
                  errores={otraEntidad ? undefined : errores.entidad}
                  marca={otraEntidad ? undefined : marcas.entidad}
                />
                {datos.municipios.length > 1 && !otraEntidad && (
                  <p className="text-xs text-muted-foreground">Con varios municipios la beneficiaria suele ser la gobernación.</p>
                )}
                {avisoEntidad && (
                  <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                    <Info size={13} className="shrink-0" />
                    {avisoEntidad}
                  </p>
                )}
              </div>
              {otraEntidad && (
                <CampoTexto
                  id="entidad-otra"
                  etiqueta="Nombre de la entidad"
                  placeholder="Ej. Ministerio de Vivienda o resguardo indígena"
                  valor={datos.entidad}
                  onCambio={cambiar("entidad")}
                  errores={errores.entidad}
                  marca={marcas.entidad}
                />
              )}
              <CampoTexto
                id="contribuyente"
                etiqueta="Contribuyente (opcional)"
                placeholder="Ej. Empresa S.A.S."
                ayuda="Quien financia y presenta el proyecto con Aliados Oxi. Si aún no lo tienen, lo agregas después en Datos de registro."
                maxLength={200}
                valor={datos.contribuyente ?? ""}
                onCambio={cambiar("contribuyente")}
                errores={errores.contribuyente}
                marca={marcas.contribuyente}
              />
            </div>
          </Step>

          <Step title="Expediente">
            {proyectoId && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Documentos del expediente</h2>
                    <p className="text-xs text-muted-foreground">
                      Sube los soportes que tengas listos. También puedes agregarlos o ajustarlos después desde el proyecto.
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-200">
                    {documentos.length} {documentos.length === 1 ? "archivo" : "archivos"}
                  </span>
                </div>
                <SubirDocumentos
                  proyectoId={proyectoId}
                  compacto={documentos.length > 0}
                  onSubido={(d) => setDocumentos((lista) => [...lista, d])}
                />
                <ListaDocumentos
                  proyectoId={proyectoId}
                  documentos={documentos}
                  onQuitado={(id) => setDocumentos((lista) => lista.filter((item) => item.id !== id))}
                />
              </div>
            )}
          </Step>

          <Step title="Evaluar">
            <div className="space-y-4 text-sm">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Revisión final antes de continuar</h2>
                <p className="text-xs text-muted-foreground">Confirma los datos del proyecto y el expediente cargado.</p>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-slate-50/70 p-4 dark:bg-white/[0.03]">
                <div>
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100">{datos.nombre}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>{datos.entidad}</span>
                    {textoMunicipios(datos.departamento, datos.municipios) && <span>{textoMunicipios(datos.departamento, datos.municipios)}</span>}
                    {datos.departamento && <span>{datos.departamento}</span>}
                    {datos.bpin?.trim() && <span>BPIN {datos.bpin.trim()}</span>}
                  </p>
                </div>

                <div className="grid gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-muted-foreground">Modalidad: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {datos.modalidad ? MODALIDADES_PROYECTO[datos.modalidad].nombre : ""}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Opción y fase: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {datos.opcion ? OPCIONES_VINCULACION[datos.opcion].nombre : ""},{" "}
                      {datos.fase ? FASES_PROYECTO[datos.fase].nombre : ""}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Línea: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : ""}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Intervención: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {datos.tipoIntervencion ? TIPOS_INTERVENCION[datos.tipoIntervencion].nombre : ""}
                    </span>
                  </div>
                  {datos.tipologia && (
                    <div>
                      <span className="text-muted-foreground">Tipología: </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{TIPOLOGIAS[datos.tipologia].nombre}</span>
                    </div>
                  )}
                  {entidadNacional && (
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">Entidad nacional competente: </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{entidadNacional}</span>
                    </div>
                  )}
                </div>

                {datos.descripcion?.trim() && (
                  <p className="line-clamp-3 border-t border-border/70 pt-2.5 text-xs text-slate-600 dark:text-slate-300">
                    {datos.descripcion.trim()}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <FileCheck2 size={14} />
                    Expediente ({documentos.length} {documentos.length === 1 ? "documento" : "documentos"})
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaso(PASO_EXPEDIENTE)}
                    className="text-xs font-medium text-azul-marca hover:underline dark:text-azul-claro-marca"
                  >
                    Gestionar documentos
                  </button>
                </div>
                {proyectoId && <ListaDocumentos proyectoId={proyectoId} documentos={documentos} />}
              </div>

              <div
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                  documentos.length > 0
                    ? "border-azul-marca/25 bg-azul-marca/5 text-slate-700 dark:border-azul-claro-marca/30 dark:bg-azul-claro-marca/10 dark:text-slate-200"
                    : "border-border bg-slate-50 text-muted-foreground dark:bg-white/[0.03]"
                }`}
              >
                <Sparkles size={15} className="mt-0.5 shrink-0 text-azul-marca dark:text-azul-claro-marca" />
                <p>
                  {documentos.length > 0
                    ? "Al pulsar Evaluar completitud, la IA contrasta los documentos cargados contra los requisitos normativos en segundo plano y abre la vista del proyecto."
                    : "Aún no hay documentos en el expediente. Puedes abrir el proyecto ahora y subirlos cuando los tengas listos."}
                </p>
              </div>
            </div>
          </Step>
        </Stepper>
        {errorGeneral && <p className="text-sm text-destructive">{errorGeneral}</p>}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-4">
        <Resumen
          datos={datos}
          documentos={documentos.length}
          paso={paso}
          onEditarDatos={() => setPaso(1)}
        />
        {datos.modalidad && datos.opcion && datos.fase ? (
          requisitos[claveCatalogo({ modalidad: datos.modalidad, opcion: datos.opcion, fase: datos.fase })]
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-white/15 dark:text-slate-400">
            Elige la modalidad, la opción de vinculación y la fase para ver qué pide el expediente.
          </p>
        )}
      </aside>
    </div>
  );
}

/** Resumen progresivo de lo diligenciado, evitando filas vacías al comenzar. */
function Resumen({
  datos,
  documentos,
  paso,
  onEditarDatos,
}: {
  datos: Datos;
  documentos: number;
  paso: number;
  onEditarDatos: () => void;
}) {
  const ubicacion = [textoMunicipios(datos.departamento, datos.municipios), datos.departamento].filter(Boolean).join(", ");
  const entidadNacional =
    datos.modalidad && datos.lineaInversion ? entidadNacionalCompetente(datos.modalidad, datos.lineaInversion) : undefined;
  const completados = CAMPOS_OBLIGATORIOS.filter((c) => Boolean(datos[c]?.trim())).length;

  const filas: [string, string | undefined][] = [
    ["Modalidad", datos.modalidad ? MODALIDADES_PROYECTO[datos.modalidad].nombre : undefined],
    ["Opción", datos.opcion ? OPCIONES_VINCULACION[datos.opcion].nombre : undefined],
    ["Fase", datos.fase ? FASES_PROYECTO[datos.fase].nombre : undefined],
    ["Línea", datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : undefined],
    ["Intervención", datos.tipoIntervencion ? TIPOS_INTERVENCION[datos.tipoIntervencion].nombre : undefined],
    ["Tipología", datos.tipologia ? TIPOLOGIAS[datos.tipologia].nombre : undefined],
    ["Nombre", datos.nombre],
    ["BPIN", datos.bpin],
    ["Beneficiaria", datos.entidad],
    ["Contribuyente", datos.contribuyente ?? undefined],
    ["Entidad nacional", entidadNacional],
    ["Ubicación", ubicacion],
    ["Documentos", documentos > 0 ? String(documentos) : undefined],
  ].filter(([, valor]) => Boolean(valor?.trim())) as [string, string][];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-slate-700 dark:text-slate-200">Resumen</h2>
        <div className="flex items-center gap-2">
          {paso >= PASO_EXPEDIENTE && (
            <button
              type="button"
              onClick={onEditarDatos}
              className="text-[11px] font-medium text-azul-marca hover:underline dark:text-azul-claro-marca"
            >
              Editar
            </button>
          )}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {completados}/{CAMPOS_OBLIGATORIOS.length}
          </span>
        </div>
      </div>

      {filas.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Completa los primeros campos para ver aquí la ficha resumida del proyecto.
        </p>
      ) : (
        <dl className="space-y-2 text-sm">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3">
              <dt className="text-xs text-slate-500 dark:text-slate-400">{etiqueta}</dt>
              <dd className="break-words text-xs font-medium text-slate-900 dark:text-slate-100">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Advierte que la fase no corresponde al proyecto y ofrece cambiarla. No bloquea: la entidad competente puede admitir la excepción. */
function AvisoFase({ aviso, onFactibilidad }: { aviso: string | null; onFactibilidad: () => void }) {
  if (!aviso) return null;
  return (
    <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="space-y-2">
        <p>{aviso}</p>
        <button type="button" onClick={onFactibilidad} className="font-medium underline underline-offset-2 hover:no-underline">
          Cambiar a factibilidad
        </button>
      </div>
    </div>
  );
}

/**
 * Opciones excluyentes como tarjetas con nombre, botón de información bajo demanda
 * e indicador visual de selección.
 */
function CampoTarjetas<T extends string>({
  nombre,
  etiqueta,
  opciones,
  valor,
  onCambio,
  errores,
  marca,
  className,
}: {
  nombre: string;
  etiqueta: string;
  opciones: { valor: T; nombre: string; descripcion: string }[];
  valor: T | "";
  onCambio: (valor: T) => void;
  errores?: string[];
  /** Fuente con que lo llenó Hugo, si lo llenó él. */
  marca?: string;
  /** Columnas de la cuadrícula. */
  className?: string;
}) {
  const grupoId = useId();
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{etiqueta}</legend>
      <div role="radiogroup" aria-invalid={errores ? true : undefined} className={`grid gap-3 ${className ?? ""}`}>
        {opciones.map((o) => {
          const elegida = valor === o.valor;
          const inputId = `${grupoId}-${o.valor}`;
          return (
            <div
              key={o.valor}
              className={`relative flex h-full items-center justify-between gap-2.5 rounded-lg border px-3.5 py-3 text-sm transition-colors has-[>input:focus-visible]:ring-3 has-[>input:focus-visible]:ring-ring/50 ${
                elegida
                  ? "border-azul-marca bg-azul-marca/5 dark:border-azul-claro-marca dark:bg-azul-claro-marca/10"
                  : errores
                    ? "border-destructive"
                    : "border-input hover:bg-slate-50 dark:hover:bg-white/5"
              }`}
            >
              <input
                id={inputId}
                type="radio"
                name={nombre}
                value={o.valor}
                checked={elegida}
                onChange={() => onCambio(o.valor)}
                className="sr-only"
              />
              <label
                htmlFor={inputId}
                className="min-w-0 flex-1 cursor-pointer font-medium leading-snug text-slate-900 after:absolute after:inset-0 after:content-[''] dark:text-slate-100"
              >
                {o.nombre}
              </label>
              <div className="relative z-10 flex shrink-0 items-center gap-2">
                <InfoAyuda titulo={o.nombre} descripcion={o.descripcion} />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none grid size-4 shrink-0 place-items-center rounded-full border transition-colors ${
                    elegida
                      ? "border-azul-marca bg-azul-marca text-white dark:border-azul-claro-marca dark:bg-azul-claro-marca dark:text-slate-950"
                      : "border-slate-300 dark:border-white/25"
                  }`}
                >
                  {elegida && <Check size={11} strokeWidth={3} />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </fieldset>
  );
}

/** Indica que el campo lo llenó Hugo y de qué documento lo sacó. Desaparece al editarlo. */
function MarcaHugo({ fuente }: { fuente: string | undefined }) {
  if (fuente === undefined) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      <OrbeOxia animado={false} className="size-3.5" />
      <span className="truncate">{fuente ? `Lo llenó Hugo. Fuente: ${fuente}` : "Lo llenó Hugo"}</span>
    </p>
  );
}

/** Botón de información que muestra una explicación al pasar el cursor o hacer clic. */
function InfoAyuda({ titulo, descripcion }: { titulo: string; descripcion: string }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        closeDelay={100}
        aria-label={`Información sobre ${titulo}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-slate-200/70 aria-expanded:text-slate-700 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 dark:aria-expanded:bg-white/10 dark:aria-expanded:text-slate-200"
      >
        <Info size={14} />
      </PopoverTrigger>
      <PopoverContent side="top" align="center">
        <p className="font-medium text-slate-900 dark:text-slate-100">{titulo}</p>
        <p className="mt-1 text-slate-600 dark:text-slate-300">{descripcion}</p>
      </PopoverContent>
    </Popover>
  );
}

function CampoTexto({
  id,
  etiqueta,
  valor,
  onCambio,
  errores,
  placeholder,
  ayuda,
  inputMode,
  maxLength,
  marca,
}: {
  id: string;
  etiqueta: string;
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  ayuda?: string;
  inputMode?: "numeric";
  maxLength?: number;
  marca?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-6 items-center gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {etiqueta}
        </label>
        {ayuda && <InfoAyuda titulo={etiqueta} descripcion={ayuda} />}
      </div>
      <Input
        id={id}
        value={valor ?? ""}
        placeholder={placeholder}
        inputMode={inputMode}
        pattern={inputMode === "numeric" ? "[0-9]*" : undefined}
        maxLength={maxLength}
        aria-invalid={errores ? true : undefined}
        onChange={(e) => {
          const limpio = inputMode === "numeric" ? e.target.value.replace(/\D/g, "") : e.target.value;
          onCambio(maxLength ? limpio.slice(0, maxLength) : limpio);
        }}
      />
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </div>
  );
}

/** Lista desplegable con búsqueda que solo admite valores de `opciones`. */
function CampoSeleccion({
  id,
  etiqueta,
  opciones,
  valor,
  onCambio,
  errores,
  placeholder,
  deshabilitado,
  marca,
}: {
  id: string;
  etiqueta: string;
  opciones: readonly string[];
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  deshabilitado?: boolean;
  marca?: string;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      <GlideSelect
        id={id}
        fullWidth
        searchable
        options={opciones}
        value={valor ?? ""}
        onChange={onCambio}
        placeholder={placeholder}
        ariaInvalid={Boolean(errores)}
        disabled={deshabilitado}
      />
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </div>
  );
}

function ListaDocumentos({
  proyectoId,
  documentos,
  onQuitado,
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  onQuitado?: (id: string) => void;
}) {
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);
  if (documentos.length === 0) return null;
  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border text-sm">
        {documentos.map((d, index) => (
          <li key={d.id} className="flex items-center gap-x-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setIndiceAbierto(index)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-x-3 text-left hover:text-azul-marca dark:hover:text-azul-claro-marca"
            >
              <IconoDocumento nombre={d.nombre} />
              <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
            </button>
            <span className="shrink-0 text-xs text-muted-foreground">{formatoTamano(d.tamanoBytes)}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Ver ${d.nombre}`}
              title="Ver documento"
              onClick={() => setIndiceAbierto(index)}
              className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
            >
              <EyeIcon />
            </Button>
            {onQuitado && <QuitarDocumento documentoId={d.id} nombre={d.nombre} onQuitado={() => onQuitado(d.id)} />}
          </li>
        ))}
      </ul>
      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indiceAbierto}
        onIndiceChange={setIndiceAbierto}
      />
    </>
  );
}
