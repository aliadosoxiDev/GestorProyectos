"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type MouseEvent, type ReactNode } from "react";
import { z } from "zod";
import { Bienvenida, type Modo } from "./asistente/bienvenida";
import { Conversacion } from "./asistente/conversacion";
import { guardarBorrador, leerBorrador, type Borrador } from "./asistente/borrador";
import { aplicarCambios, mensajeDeHugo, type Mensaje, type Turno, type Respuesta } from "../entrevista";
import { ArrowLeft, Check, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { olvidarRutaActual } from "@/components/layout/volver";
import { Step, Stepper } from "@/components/ui/stepper";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, TipoIntervencion } from "@/db/schema";
import { actualizarProyecto, adjuntarBorrador, crearProyecto } from "../actions";
import { claveCatalogo, type ClaveCatalogo } from "@/features/catalogos/catalogo";
import { entidadesDe, municipiosDe } from "@/features/catalogos/divipola";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { buscarOpcion, claveComparacion, type CampoLectura, type ValorLectura } from "../lectura-expediente";
import { entidadNacionalCompetente, lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { crearProyectoSchema } from "../schemas";
import { nombreTipologia, tipologiasDe, type Tipologia } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import type { DocumentoVisor } from "../types";
import {
  DATOS_VACIOS,
  OTRA_ENTIDAD,
  PASO_DATOS,
  type CampoAsistente,
  type DatosAsistente,
  type ErroresAsistente,
  type MarcasAsistente,
} from "./asistente/formulario";
import { PasoDatos } from "./asistente/paso-datos";
import { PasoEvaluar } from "./asistente/paso-evaluar";
import { PasoExpediente } from "./asistente/paso-expediente";
import { PasoUbicacion } from "./asistente/paso-ubicacion";
import { progresoFicha, ResumenProyecto } from "./asistente/resumen-proyecto";
import { LectorExpediente, type ArchivoLeido, type Propuesta } from "@/features/proyectos/components/expediente/lector-expediente";

const PASO_EXPEDIENTE = 3;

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
  fase: "Fase de presentación",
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
  d: DatosAsistente,
  otraEntidad: boolean,
  campo: CampoLectura,
  valor: ValorLectura,
): { datos: DatosAsistente; otraEntidad: boolean } | null {
  const admitida = (n: DatosAsistente) =>
    !n.lineaInversion || !n.modalidad || !n.opcion || lineasAdmitidas(n.modalidad, n.opcion).includes(n.lineaInversion);
  const conEntidadVigente = (n: DatosAsistente) =>
    otraEntidad || !n.entidad || entidadesDe(n.departamento, n.municipios).includes(n.entidad) ? n : { ...n, entidad: "" };

  switch (campo) {
    case "modalidad":
    case "opcion": {
      const nuevo = { ...d, [campo]: valor } as DatosAsistente;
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
function conTipologiaVigente(d: DatosAsistente): DatosAsistente {
  return d.tipologia && !tipologiasDe(d.lineaInversion || null).includes(d.tipologia) ? { ...d, tipologia: "" } : d;
}

/** Un proyecto en ideación que se retoma para pasarlo a estructuración. */
export type ProyectoRetomado = {
  id: string;
  datos: DatosAsistente;
  documentos: DocumentoVisor[];
};

type PropsAsistente = {
  requisitos: Record<ClaveCatalogo, ReactNode>;
  evaluarProyecto: (proyectoId: string) => Promise<unknown>;
  retomado?: ProyectoRetomado;
  usuarioId?: string;
};

/**
 * Con Cache Components la página no se desmonta al navegar: queda oculta con
 * `<Activity>` y conserva su estado. Si el asistente ya guardó el proyecto, al
 * ocultarse se monta de nuevo para que la próxima visita empiece de cero y no
 * muestre el proyecto anterior. Un borrador sin guardar se conserva.
 */
export function AsistenteProyecto(props: PropsAsistente) {
  const [ronda, setRonda] = useState(0);
  const guardo = useRef(false);

  useLayoutEffect(
    () => () => {
      if (!guardo.current) return;
      guardo.current = false;
      setRonda((r) => r + 1);
    },
    [],
  );

  return (
    <Entrada
      key={ronda}
      {...props}
      onGuardado={() => {
        guardo.current = true;
      }}
    />
  );
}

type PropsEntrada = PropsAsistente & { onGuardado: () => void };

const suscribir = () => () => {};

function Entrada(props: PropsEntrada) {
  const clave = `proyecto:v1:${props.usuarioId}`;
  const [inicio, setInicio] = useState<Borrador | null>(null);
  const [local, setLocal] = useState<Borrador | null>();
  const hidratado = useSyncExternalStore(suscribir, () => true, () => false);
  const previo = useMemo(() => local !== undefined ? local : (hidratado && props.usuarioId ? leerBorrador(clave) : null),
    [clave, hidratado, local, props.usuarioId]);

  function elegir(modo: Modo) {
    if (previo && !window.confirm("¿Empezar de nuevo? Se reemplazará el borrador de este navegador.")) return;
    const texto = modo === "idea"
      ? "Cuéntame, ¿qué problema quieres resolver o qué oportunidad has identificado?"
      : "Puedes subir el expediente o contarme qué avances tienes. ¿En qué punto está el proyecto?";
    setInicio({
      modo, datos: { ...DATOS_VACIOS, estado: modo === "idea" ? "ideacion" : "" },
      mensajes: modo === "manual" ? [] : [{ autor: "hugo", texto }],
      archivos: [], marcas: {}, otraEntidad: false,
    });
  }
  if (!inicio && !props.retomado) {
    return (
      <Bienvenida elegir={elegir} retomar={previo ? () => setInicio(previo) : undefined}
        descartar={() => {
          if (!window.confirm("¿Descartar la ficha y la conversación guardadas en este navegador?")) return;
          guardarBorrador(clave, null);
          setLocal(null);
        }} />
    );
  }
  return <Asistente {...props} inicio={inicio} clave={clave} volver={(actual) => {
    setLocal(actual);
    setInicio(null);
  }} />;
}

/**
 * El proyecto se crea al cerrar el paso 2 para poder subir archivos. Si la
 * persona vuelve atrás, ese paso guarda los cambios sobre el mismo proyecto.
 *
 * Con `retomado`, el asistente abre un proyecto en ideación para completar la
 * clasificación normativa: el paso 2 lo guarda ya en estructuración.
 *
 * Los archivos que Hugo lee antes de la creación pasan al expediente. Hugo
 * llena campos vacíos o que ya había llenado y propone los demás cambios.
 *
 * La página aporta el panel de requisitos por catálogo y la acción de evaluar.
 */
function Asistente({
  requisitos,
  evaluarProyecto,
  retomado,
  onGuardado, inicio, clave, volver, usuarioId,
}: PropsEntrada & { inicio: Borrador | null; clave: string; volver: (actual: Borrador | null) => void }) {
  const modo = inicio?.modo ?? "manual";
  const [revision, setRevision] = useState(modo === "manual");
  const [mensajes, setMensajes] = useState(inicio?.mensajes ?? []);
  const [turno, setTurno] = useState<Turno | null>(null);
  const [fallo, setFallo] = useState<Turno | null>(null);
  const [sinGuardado, setSinGuardado] = useState(false);
  const [adjuntar, setAdjuntar] = useState(modo === "expediente" || Boolean(inicio?.archivos.length));
  const router = useRouter();
  const contenedorRef = useRef<HTMLDivElement>(null);
  const [paso, setPaso] = useState(1);
  const [datos, setDatos] = useState(retomado?.datos ?? inicio?.datos ?? DATOS_VACIOS);
  const [errores, setErrores] = useState<ErroresAsistente>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [avisoLinea, setAvisoLinea] = useState<string | null>(null);
  const [avisoEntidad, setAvisoEntidad] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(retomado?.id ?? null);
  /** Datos tal como quedaron en la BD, para no guardar si nada cambió. */
  const [guardados, setGuardados] = useState<DatosAsistente | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoVisor[]>(retomado?.documentos ?? []);
  const [pendiente, iniciar] = useTransition();
  /** La entidad se escribe a mano en lugar de elegirse de la ubicación. */
  const [otraEntidad, setOtraEntidad] = useState(() =>
    inicio?.otraEntidad ?? Boolean(retomado?.datos.entidad && !entidadesDe(retomado.datos.departamento, retomado.datos.municipios).includes(retomado.datos.entidad)),
  );
  /** Archivos que leyó Hugo y que pasan al expediente al crear el proyecto. */
  const [archivosHugo, setArchivosHugo] = useState<ArchivoLeido[]>(inicio?.archivos ?? []);
  const [leyendoHugo, setLeyendoHugo] = useState(false);
  /** Campos que llenó Hugo y que nadie ha tocado, con la fuente de donde los sacó. */
  const [marcas, setMarcas] = useState<MarcasAsistente>(inicio?.marcas ?? {});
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

  /** Solo en estructuración el agente evalúa el expediente al terminar. En ideación aún no hay qué evaluar y en formulación ya se cumplió. */
  const evaluaAlTerminar = datos.estado === "expediente" && documentos.length > 0;
  const hayCambios = !guardados || JSON.stringify(guardados) !== JSON.stringify(datos);
  const entidadNacional =
    datos.modalidad && datos.lineaInversion ? entidadNacionalCompetente(datos.modalidad, datos.lineaInversion) : undefined;

  const conversando = !revision && !proyectoId;
  const ocupado = leyendoHugo || Boolean(turno) || pendiente;
  const { lista: fichaLista } = progresoFicha(datos);
  const borrador = useMemo(() => ({
    modo, datos, marcas, mensajes, archivos: archivosHugo, otraEntidad,
  }), [modo, datos, marcas, mensajes, archivosHugo, otraEntidad]);

  const conContenido = mensajes.length > 1 || archivosHugo.length > 0 || Object.entries(datos).some(([campo, valor]) =>
    campo === "estado" && modo === "idea" ? valor !== "ideacion" : Boolean(valor?.length));

  useEffect(() => {
    if (!usuarioId || proyectoId) return;
    guardarBorrador(clave, conContenido ? borrador : null, setSinGuardado);
  }, [clave, borrador, usuarioId, proyectoId, conContenido]);

  function preguntar(texto?: string, dudas?: string[]) {
    if (modo === "manual") return;
    const historial: Mensaje[] = texto ? [...mensajes, { autor: "usuario", texto }] : mensajes;
    setMensajes(historial);
    setFallo(null);
    setTurno({
      id: crypto.randomUUID(), modo, lectura: !texto, mensajes: historial.slice(-20),
      ficha: JSON.stringify({ datos: datosRef.current, fuentes: marcasRef.current, dudas }),
    });
  }

  function responder(respuesta: Respuesta | null) {
    setTurno(null);
    if (!respuesta?.texto.trim()) {
      setFallo(turno);
      return;
    }
    if (!turno?.lectura) {
      aplicarCambios(respuesta, () => datosRef.current.departamento ?? "", recibirDeHugo);
      setDatos((d) => ({
        ...d, estado: d.estado || respuesta.estado || "", origen: d.origen || respuesta.origen || "",
        formuladoPor: d.formuladoPor || respuesta.formuladoPor?.slice(0, 200) || "",
      }));
    }
    setMensajes((lista) => [...lista, mensajeDeHugo(respuesta)]);
  }

  function revisar() {
    setPaso(1);
    setRevision(true);
  }

  useEffect(() => {
    if (!leyendoHugo && !(!proyectoId && conContenido && sinGuardado)) return;
    const confirmarSalida = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", confirmarSalida);
    return () => window.removeEventListener("beforeunload", confirmarSalida);
  }, [proyectoId, conContenido, sinGuardado, leyendoHugo]);

  /** Quita el error de los campos tocados: ya no describe lo que hay escrito. */
  const limpiarErrores = (...campos: CampoAsistente[]) =>
    setErrores((e) =>
      campos.some((c) => e[c]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k as CampoAsistente))) : e,
    );

  /** Lo que toca la persona deja de ser de Hugo, y las marcas de campos que quedaron vacíos sobran. */
  function quitarMarcas(campos: CampoAsistente[], datosNuevos?: DatosAsistente) {
    setMarcas((actuales) => {
      const quedan = Object.fromEntries(
        Object.entries(actuales).filter(
          ([c]) => !campos.includes(c as CampoAsistente) && !(datosNuevos && estaVacio(datosNuevos[c as CampoLectura])),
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
    if (datosRef.current.estado === "ideacion" && ["modalidad", "opcion", "fase", "lineaInversion", "tipoIntervencion", "tipologia"].includes(campo)) return false;
    if (campo === "descripcion" && mismoValor(actual, valor)) return false;
    if (estaVacio(actual) || campo in marcasRef.current) return ponerDeHugo(campo, valor, fuente);
    if (mismoValor(actual, valor) || !conValorDeHugo(datosRef.current, otraEntidadRef.current, campo, valor)) return false;
    const propuesta = { campo, etiqueta: ETIQUETAS_LECTURA[campo], texto: textoValor(campo, valor), valor, fuente };
    setPropuestas((lista) => [...lista.filter((p) => p.campo !== campo), propuesta]);
    return false;
  }

  const cambiar = (campo: CampoAsistente) => (valor: string) => {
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
    quitarMarcas(Object.keys(cambio) as CampoAsistente[], admitida ? nuevo : { ...nuevo, lineaInversion: "" });
    limpiarErrores(...(Object.keys(cambio) as CampoAsistente[]));
  }

  /** Cambia la ubicación y suelta la entidad elegida si ya no corresponde a ella. */
  function cambiarUbicacion(cambio: Pick<DatosAsistente, "departamento" | "municipios">) {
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
          if (usuarioId) guardarBorrador(clave, null);
          onGuardado();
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
      olvidarRutaActual(retomado ? `/proyectos/${retomado.id}/estructurar` : "/proyectos/nuevo");
      router.replace(`/proyectos/${proyectoId}`);
    };
    if (!evaluaAlTerminar) {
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
  const textoFinal = pendiente ? "Enviando…" : evaluaAlTerminar ? "Evaluar completitud" : "Ir al proyecto";

  const sinLector = !adjuntar && propuestas.length === 0;

  return (
    <div
      ref={contenedorRef}
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-3",
        conversando && sinLector && "lg:overflow-hidden",
      )}
    >
      {!proyectoId && (
        <div className="shrink-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <button
              type="button"
              disabled={ocupado}
              className="flex items-center gap-1.5 py-1 hover:text-foreground hover:underline disabled:opacity-50"
              onClick={() => {
                if (revision && modo !== "manual") setRevision(false);
                else volver(conContenido ? borrador : null);
              }}
            >
              <ArrowLeft size={14} /> {revision && modo !== "manual" ? "Volver a Hugo" : "Volver al inicio"}
            </button>
            {conContenido && (
              <span className="inline-flex items-center gap-1.5">
                {!sinGuardado && <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />}
                {sinGuardado ? "No se pudo guardar en este navegador" : "Borrador guardado en este navegador"}
              </span>
            )}
          </div>

          {modo !== "manual" && (
            <nav
              aria-label="Etapas del asistente"
              className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
            >
              <button
                type="button"
                disabled={conversando || ocupado}
                onClick={() => setRevision(false)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1 font-medium transition-colors",
                  conversando
                    ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-100 dark:ring-white/15"
                    : "cursor-pointer text-slate-600 hover:bg-white hover:text-slate-900 disabled:cursor-default dark:text-slate-300 dark:hover:bg-white/10",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-full text-[11px] font-semibold",
                    conversando
                      ? "bg-azul-marca text-white"
                      : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {conversando ? "1" : <Check size={12} strokeWidth={2.5} />}
                </span>
                <span>Conversar con Hugo</span>
              </button>
              <ChevronRight size={14} className="text-slate-400" />
              <button
                type="button"
                disabled={!conversando || ocupado}
                onClick={revisar}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1 font-medium transition-colors",
                  !conversando
                    ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-100 dark:ring-white/15"
                    : "cursor-pointer text-slate-600 hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-full text-[11px] font-semibold",
                    !conversando
                      ? "bg-azul-marca text-white"
                      : "bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-300",
                  )}
                >
                  2
                </span>
                <span>Revisar ficha y crear</span>
              </button>
            </nav>
          )}
        </div>
      )}

      <div
        className={cn(
          "grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]",
          conversando ? "lg:min-h-0 lg:flex-1 lg:items-stretch" : "items-start",
        )}
      >
        <div className={cn("flex flex-col gap-3", conversando && "lg:min-h-0 lg:h-full")}>
        {!proyectoId && (adjuntar || propuestas.length > 0) && (
          <fieldset disabled={Boolean(turno) || pendiente}>
          <LectorExpediente
            onLeido={conversando ? (dudas) => preguntar(undefined, dudas) : undefined}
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
          </fieldset>
        )}
        {conversando && usuarioId && (
          <Conversacion mensajes={mensajes} turno={turno} usuarioId={usuarioId}
            modo={modo === "expediente" ? "expediente" : "idea"} fichaLista={fichaLista}
            enviar={preguntar} terminar={responder} leyendo={leyendoHugo} revisar={revisar}
            adjuntar={adjuntar ? undefined : () => setAdjuntar(true)}
            error={Boolean(fallo)} reintentar={() => {
              if (fallo) setTurno({ ...fallo, id: crypto.randomUUID() });
              setFallo(null);
            }} />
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

        {!conversando && <Stepper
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
            <PasoDatos
              datos={datos}
              errores={errores}
              marcas={marcas}
              cambiar={cambiar}
              cambiarAdmision={cambiarAdmision}
              avisoLinea={avisoLinea}
              entidadNacional={entidadNacional}
            />
          </Step>

          <Step title="Ubicación">
            <PasoUbicacion
              datos={datos}
              errores={errores}
              marcas={marcas}
              cambiar={cambiar}
              cambiarUbicacion={cambiarUbicacion}
              elegirEntidad={elegirEntidad}
              otraEntidad={otraEntidad}
              avisoEntidad={avisoEntidad}
            />
          </Step>

          <Step title="Expediente">
            {proyectoId && (
              <PasoExpediente
                proyectoId={proyectoId}
                documentos={documentos}
                onSubido={(d) => setDocumentos((lista) => [...lista, d])}
                onQuitado={(id) => setDocumentos((lista) => lista.filter((item) => item.id !== id))}
              />
            )}
          </Step>

          <Step title={datos.estado === "expediente" ? "Evaluar" : "Confirmar"}>
            <PasoEvaluar
              evaluaAlTerminar={evaluaAlTerminar}
              datos={datos}
              proyectoId={proyectoId}
              documentos={documentos}
              entidadNacional={entidadNacional}
              onGestionarDocumentos={() => setPaso(PASO_EXPEDIENTE)}
            />
          </Step>
        </Stepper>}
        {errorGeneral && <p className="text-sm text-destructive">{errorGeneral}</p>}
      </div>

      <aside
        className={cn(
          "space-y-4",
          conversando ? "scroll-sutil lg:min-h-0 lg:max-h-full lg:overflow-y-auto" : "lg:sticky lg:top-4",
        )}
      >
        <ResumenProyecto
          datos={datos}
          documentos={documentos.length + archivosHugo.length}
          entidadNacional={entidadNacional}
          marcas={conversando ? marcas : undefined}
          enConversacion={conversando}
          ocupado={ocupado}
          editable={conversando ? !ocupado : paso >= PASO_EXPEDIENTE}
          onEditarDatos={revisar}
        />
        {!conversando && (
          datos.modalidad && datos.opcion && datos.fase ? (
            requisitos[claveCatalogo({ modalidad: datos.modalidad, opcion: datos.opcion, fase: datos.fase })]
          ) : datos.estado === "ideacion" ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-white/15 dark:text-slate-400">
              En ideación el expediente aún no se evalúa. Los requisitos aparecen al elegir la clasificación normativa.
            </p>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-white/15 dark:text-slate-400">
              Elige la modalidad, la opción de vinculación y la fase para ver qué pide el expediente.
            </p>
          )
        )}
      </aside>
      </div>
    </div>
  );
}
