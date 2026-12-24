"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type MouseEvent, type ReactNode } from "react";
import { z } from "zod";
import { Bienvenida, type Modo } from "./asistente/bienvenida";
import { Conversacion } from "./asistente/conversacion";
import { guardarBorrador, leerBorrador, type Borrador } from "./asistente/borrador";
import { aplicarCambios, MAX_ARCHIVOS_TURNO, mensajeDeHugo, nombreEnConversacion, type Mensaje, type Turno, type Respuesta } from "../entrevista";
import { ArrowLeft, CheckCircle2, Info, PanelRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FuenteEdicion } from "@/lib/reproduccion-edicion";
import { olvidarRutaActual } from "@/components/layout/volver";
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Step, Stepper } from "@/components/ui/stepper";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, TipoIntervencion, TerritorioProyecto } from "@/db/schema";
import { actualizarProyecto, adjuntarBorrador, crearProyecto, estadoExpedienteDrive } from "../actions";
import { vincularCarpetaDrive } from "@/features/expediente/actions";
import { claveCatalogo, type ClaveCatalogo } from "@/features/catalogos/catalogo";
import { entidadesDe, municipiosDe } from "@/features/catalogos/divipola";
import { textoCobertura } from "@/features/catalogos/territorios";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { buscarOpcion, claveComparacion, type CampoLectura, type ValorLectura } from "../lectura-expediente";
import { entidadNacionalCompetente, lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { crearProyectoSchema } from "../schemas";
import type { CarpetaDriveBorrador } from "@/features/expediente/schemas";
import { nombreTipologia, tipologiasDe, type Tipologia } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import type { DocumentoVisor } from "@/features/expediente/types";
import { enTandas } from "@/lib/en-paralelo";
import {
  progresoFicha,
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
import { cambiosVisualesFicha, useReproduccionFicha, type CampoFicha } from "./asistente/reproduccion-ficha";
import { ResumenProyecto } from "./asistente/resumen-proyecto";
import { LectorExpediente, type ArchivoLeido, type Propuesta } from "./asistente/lector-expediente";

const PASO_EXPEDIENTE = 3;

/** Archivos por llamada a `adjuntarBorrador`, que admite hasta 60. */
const TANDA_ADJUNTAR = 25;

/** Cómo se nombra cada campo en las propuestas de Hugo. */
const ETIQUETAS_LECTURA: Record<CampoLectura, string> = {
  nombre: "Nombre",
  bpin: "BPIN",
  descripcion: "Descripción",
  departamento: "Departamento",
  municipios: "Municipios",
  entidad: "Entidad beneficiaria",
  otrosTerritorios: "Otros departamentos",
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
  if (Array.isArray(valor)) {
    return valor
      .map((v) => (typeof v === "string" ? v : [textoCobertura(v), v.entidad].filter(Boolean).join(", ")))
      .join(campo === "otrosTerritorios" ? ". " : ", ");
  }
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

const estaVacio = (valor: string | readonly unknown[] | null | undefined) => (typeof valor === "string" ? !valor.trim() : !valor?.length);

function mismoValor(actual: string | readonly unknown[] | null | undefined, nuevo: ValorLectura) {
  if (typeof actual === "object" || typeof nuevo !== "string") return JSON.stringify(actual) === JSON.stringify(nuevo);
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
      const otrosTerritorios = d.otrosTerritorios.filter((t) => t.departamento !== valor);
      return { datos: conEntidadVigente({ ...d, departamento: valor, municipios, otrosTerritorios }), otraEntidad };
    }
    case "municipios": {
      if (!Array.isArray(valor)) return null;
      const posibles = municipiosDe(d.departamento);
      const municipios = valor.filter((m) => typeof m === "string" && posibles.includes(m)) as string[];
      return municipios.length > 0 ? { datos: conEntidadVigente({ ...d, municipios }), otraEntidad } : null;
    }
    case "otrosTerritorios": {
      if (!Array.isArray(valor) || !d.departamento) return null;
      const otrosTerritorios = (valor as TerritorioProyecto[]).filter((t) => t.departamento !== d.departamento);
      return otrosTerritorios.length > 0 ? { datos: { ...d, otrosTerritorios }, otraEntidad } : null;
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
  /** Pide a Hugo la idea de un proyecto recién creado con expediente. Solo al crear. */
  idearProyecto?: (proyectoId: string) => Promise<unknown>;
  retomado?: ProyectoRetomado;
  usuarioId?: string;
  /** Correo de la cuenta de servicio de Drive. Sin él, no se ofrece vincular carpeta. */
  correoDrive?: string | null;
  /** True cuando el Google Picker está configurado para elegir la carpeta desde Drive. */
  pickerDriveDisponible?: boolean;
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
      : "Puedes subir el expediente o contarme qué avances tienes. Con eso armo la ficha y, al crearlo, la idea del proyecto. ¿Qué problema atiende?";
    setInicio({
      modo, datos: DATOS_VACIOS,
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
  idearProyecto,
  retomado,
  correoDrive,
  pickerDriveDisponible,
  onGuardado, inicio, clave, volver, usuarioId,
}: PropsEntrada & { inicio: Borrador | null; clave: string; volver: (actual: Borrador | null) => void }) {
  const modo = inicio?.modo ?? "manual";
  const [editar, setEditar] = useState<CampoAsistente | null>(null);
  const [oculta, setOculta] = useState(false);
  const [movil, setMovil] = useState(false);
  const soltarRef = useRef<(transferencia: DataTransfer) => void>(null);
  const [revision, setRevision] = useState(modo === "manual");
  const [mensajes, setMensajes] = useState(inicio?.mensajes ?? []);
  const [turno, setTurno] = useState<Turno | null>(null);
  const [fallo, setFallo] = useState<Turno | null>(null);
  const [sinGuardado, setSinGuardado] = useState(false);
  const [adjuntar, setAdjuntar] = useState(modo === "expediente" || Boolean(inicio?.archivos.length) || Boolean(inicio?.carpetaDrive));
  const [modalExpediente, setModalExpediente] = useState(false);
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
  /** Carpeta de Drive elegida antes de crear el proyecto: se vincula al crearlo. */
  const [carpetaDrive, setCarpetaDrive] = useState<CarpetaDriveBorrador | null>(inicio?.carpetaDrive ?? null);
  /** Carpeta de Drive ya vinculada al proyecto recién creado, para mostrarla en el paso 3. */
  const [carpetaVinculada, setCarpetaVinculada] = useState<CarpetaDriveBorrador | null>(null);
  const [sincronizandoDrive, setSincronizandoDrive] = useState(false);
  const [leyendoHugo, setLeyendoHugo] = useState(false);
  /** Campos que llenó Hugo y que nadie ha tocado, con la fuente de donde los sacó. */
  const [marcas, setMarcas] = useState<MarcasAsistente>(inicio?.marcas ?? {});
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [animacionFicha, setAnimacionFicha] = useState<{
    fuente: FuenteEdicion<CampoFicha>;
    antes: DatosAsistente;
  } | null>(null);
  const lecturaAnimacionRef = useRef<{ clave: string; antes: DatosAsistente } | null>(null);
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

  /** Solo en estructuración el agente evalúa el expediente al terminar. En ideación aún no hay qué evaluar. */
  const evaluaAlTerminar = datos.estado === "expediente" && documentos.length > 0;
  /** Un proyecto nuevo que trae expediente cruza Ideación con la idea que Hugo arma de ese material. */
  const ideaAlTerminar = Boolean(idearProyecto) && !retomado && datos.estado === "ideacion" && (documentos.length > 0 || Boolean(carpetaVinculada));
  const hayCambios = !guardados || JSON.stringify(guardados) !== JSON.stringify(datos);
  const entidadNacional =
    datos.modalidad && datos.lineaInversion ? entidadNacionalCompetente(datos.modalidad, datos.lineaInversion) : undefined;

  const conversando = !revision && !proyectoId;
  const edicionFicha = useReproduccionFicha(
    conversando ? (animacionFicha?.fuente ?? null) : null,
    () => setAnimacionFicha(null),
  );
  const ocupado = leyendoHugo || Boolean(turno) || pendiente;
  const { lista: fichaLista } = progresoFicha(datos);
  const borrador = useMemo(() => ({
    modo, datos, marcas, mensajes, archivos: archivosHugo, ...(carpetaDrive ? { carpetaDrive } : {}), otraEntidad,
  }), [modo, datos, marcas, mensajes, archivosHugo, carpetaDrive, otraEntidad]);

  const conContenido = mensajes.length > 1 || archivosHugo.length > 0 || Boolean(carpetaDrive) || Object.entries(datos).some(([campo, valor]) =>
    campo !== "estado" && Boolean(valor?.length));

  useEffect(() => {
    if (!usuarioId || proyectoId) return;
    guardarBorrador(clave, conContenido ? borrador : null, setSinGuardado);
  }, [clave, borrador, usuarioId, proyectoId, conContenido]);

  useEffect(() => {
    if (!proyectoId || !carpetaVinculada || !sincronizandoDrive) return;
    let cancelado = false;
    const consultar = async () => {
      try {
        const estado = await estadoExpedienteDrive(proyectoId);
        if (cancelado || !estado) return;
        setDocumentos(estado.documentos);
        if (!estado.sincronizando) setSincronizandoDrive(false);
      } catch {
        // Si un sondeo falla, se reintenta en el siguiente intervalo.
      }
    };
    void consultar();
    const id = setInterval(() => void consultar(), 2000);
    return () => {
      cancelado = true;
      clearInterval(id);
    };
  }, [proyectoId, carpetaVinculada, sincronizandoDrive]);

  function preguntar(texto?: string, dudas?: string[]) {
    if (modo === "manual") return;
    const historial: Mensaje[] = texto ? [...mensajes, { autor: "usuario", texto }] : mensajes;
    setMensajes(historial);
    setFallo(null);
    setTurno({
      id: crypto.randomUUID(), modo, lectura: !texto, mensajes: historial.slice(-20),
      ficha: JSON.stringify({ pendientes: progresoFicha(datosRef.current).pendientes, datos: datosRef.current, fuentes: marcasRef.current, dudas }),
      archivos: archivosHugo.slice(0, MAX_ARCHIVOS_TURNO).map(({ nombre, mimeType, storagePath }) => ({ nombre, mimeType, storagePath })),
      archivosOmitidos: Math.max(archivosHugo.length - MAX_ARCHIVOS_TURNO, 0),
      ...(carpetaDrive ? { carpetaDriveId: carpetaDrive.carpetaId } : {}),
    });
  }

  function responder(respuesta: Respuesta | null) {
    setTurno(null);
    if (!respuesta?.texto.trim()) {
      setFallo(turno);
      return;
    }
    if (!turno?.lectura) {
      const antes = datosRef.current;
      aplicarCambios(respuesta, () => datosRef.current.departamento ?? "", recibirDeHugo);
      const actualizado: DatosAsistente = {
        ...datosRef.current,
        origen: datosRef.current.origen || respuesta.origen || "",
        formuladoPor: datosRef.current.formuladoPor || respuesta.formuladoPor?.slice(0, 200) || "",
      };
      datosRef.current = actualizado;
      setDatos(actualizado);
      const objetivos = cambiosVisualesFicha(antes, actualizado);
      if (objetivos.length > 0) {
        setAnimacionFicha({
          fuente: { clave: crypto.randomUUID(), objetivos, final: true, confirmada: true },
          antes,
        });
      }
    }
    setMensajes((lista) => [...lista, mensajeDeHugo(respuesta)]);
  }

  function revisar() {
    setAnimacionFicha(null);
    setMovil(false);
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
    const lectura = lecturaAnimacionRef.current;
    if (lectura) {
      const objetivos = cambiosVisualesFicha(lectura.antes, r.datos);
      if (objetivos.length > 0) {
        setAnimacionFicha({
          fuente: { clave: lectura.clave, objetivos, final: false, confirmada: false },
          antes: lectura.antes,
        });
      }
    }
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
    setAnimacionFicha(null);
    setDatos((d) => conTipologiaVigente({ ...d, [campo]: valor }));
    quitarMarcas([campo]);
    limpiarErrores(campo);
    if (campo === "lineaInversion") setAvisoLinea(null);
    if (campo === "entidad") setAvisoEntidad(null);
  };

  /** Cambia la modalidad o la opción y suelta la línea de inversión si ya no la admiten. */
  function cambiarAdmision(cambio: { modalidad: Modalidad } | { opcion: OpcionVinculacion }) {
    setAnimacionFicha(null);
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
    setAnimacionFicha(null);
    const nuevo = { ...datos, ...cambio };
    const vigente = !datos.entidad || otraEntidad || entidadesDe(nuevo.departamento, nuevo.municipios).includes(datos.entidad);
    setDatos(vigente ? nuevo : { ...nuevo, entidad: "" });
    setAvisoEntidad(vigente ? null : "Se limpió la entidad anterior porque no corresponde a la nueva ubicación.");
    quitarMarcas(["departamento", "municipios"], vigente ? nuevo : { ...nuevo, entidad: "" });
    limpiarErrores("departamento", "municipios");
  }

  function cambiarOtrosTerritorios(otrosTerritorios: TerritorioProyecto[]) {
    setAnimacionFicha(null);
    setDatos((d) => ({ ...d, otrosTerritorios }));
    quitarMarcas(["otrosTerritorios"]);
    limpiarErrores("otrosTerritorios");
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
          if (carpetaDrive) {
            const elegida = carpetaDrive;
            setCarpetaDrive(null);
            const falloDrive = await vincularCarpetaDrive({ proyectoId: r.id, enlace: elegida.enlace });
            if (falloDrive) setErrorGeneral(falloDrive.error);
            else {
              setCarpetaVinculada(elegida);
              setSincronizandoDrive(true);
            }
          }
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
    if (ideaAlTerminar && idearProyecto) {
      iniciar(async () => {
        try {
          await idearProyecto(proyectoId);
          irAlProyecto();
        } catch {
          setErrorGeneral("No se pudo pedir la idea a Hugo. Puedes pedírsela desde el proyecto.");
        }
      });
      return;
    }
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

  /**
   * Los archivos que leyó Hugo pasan al expediente del proyecto recién creado,
   * en tandas: un expediente puede traer cientos de archivos.
   */
  async function pasarAlExpediente(id: string) {
    const archivos = archivosHugo;
    setArchivosHugo([]);
    const fallidos: string[] = [];
    // En serie: el navegador encola las Server Actions de todos modos. Cada tanda corre en paralelo en el servidor.
    for (const tanda of enTandas(archivos, TANDA_ADJUNTAR)) {
      try {
        const resultado = await adjuntarBorrador({ proyectoId: id, archivos: tanda });
        setDocumentos((lista) => [...lista, ...resultado.documentos]);
        fallidos.push(...resultado.fallidos);
      } catch {
        fallidos.push(...tanda.map((a) => a.nombre));
      }
    }
    if (fallidos.length > 0) {
      const nombres = fallidos.slice(0, 5).join(", ") + (fallidos.length > 5 ? ` y ${fallidos.length - 5} más` : "");
      setErrorGeneral(`No se pudieron pasar al expediente: ${nombres}. Súbelos de nuevo.`);
    }
  }

  const textoPaso2 = proyectoId
    ? pendiente ? "Guardando…" : "Guardar cambios"
    : pendiente ? "Creando…" : "Crear proyecto";
  const textoSiguiente = paso === 2 ? textoPaso2 : "Continuar";
  const textoFinal = pendiente ? "Enviando…" : evaluaAlTerminar ? "Evaluar completitud" : ideaAlTerminar ? "Armar la idea con Hugo" : "Ir al proyecto";

  const formularioDatos = (
    <PasoDatos
      datos={datos}
      errores={errores}
      marcas={marcas}
      cambiar={cambiar}
      cambiarAdmision={cambiarAdmision}
      avisoLinea={avisoLinea}
      entidadNacional={entidadNacional}
    />
  );
  const formularioUbicacion = (
    <PasoUbicacion
      datos={datos}
      errores={errores}
      marcas={marcas}
      cambiar={cambiar}
      cambiarUbicacion={cambiarUbicacion}
      cambiarOtrosTerritorios={cambiarOtrosTerritorios}
      elegirEntidad={elegirEntidad}
      otraEntidad={otraEntidad}
      avisoEntidad={avisoEntidad}
    />
  );
  const nombreSugerido = !datos.nombre && conversando ? nombreEnConversacion(mensajes) : undefined;
  const mostrarLector = adjuntar || propuestas.length > 0;
  const ubicacion = editar && ["entidad", "departamento", "municipios", "otrosTerritorios", "contribuyente"].includes(editar);

  return (
    <div
      ref={contenedorRef}
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-3",
        conversando && "min-h-[26rem] overflow-hidden",
      )}
    >
      {!proyectoId && (
        <div className="relative shrink-0 space-y-2 xl:space-y-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground xl:min-h-9">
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
            <nav aria-label="Etapas del asistente" className="flex items-center justify-center gap-3 pb-1 text-xs font-medium sm:text-sm xl:absolute xl:top-0 xl:left-1/2 xl:-translate-x-1/2 xl:whitespace-nowrap">
              {["Construir la idea", "Revisar y crear"].map((titulo, i) => {
                const activo = conversando === (i === 0);
                return (
                  <button key={titulo} type="button" aria-current={activo ? "step" : undefined}
                    disabled={activo || ocupado} onClick={i === 0 ? () => setRevision(false) : revisar}
                    className={cn("flex items-center gap-2 py-1 enabled:hover:underline", !activo && "text-muted-foreground",
                      i === 1 && "before:mr-1 before:h-px before:w-6 before:bg-border sm:before:w-16")}>
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs", activo ? "bg-azul-marca text-white" : "bg-muted")}>
                      {i + 1}
                    </span>
                    {titulo}
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      )}

      {conversando && (
        <Dialog open={!!editar} onOpenChange={(abierto) => { if (!abierto) setEditar(null); }}>
          <DialogContent className="max-h-[88dvh] max-w-3xl"
            initialFocus={() => {
              const campo = editar === "entidad" && otraEntidad ? "entidad-otra" : editar;
              const objetivo = document.querySelector<HTMLElement>(`[data-slot="dialog-content"] :is(#${campo}, [name="${campo}"])`);
              objetivo?.scrollIntoView({ block: "center" });
              return objetivo;
            }}>
            <DialogHeader><DialogTitle>Editar ficha</DialogTitle></DialogHeader>
            <div className="scroll-sutil overflow-y-auto p-5">{ubicacion ? formularioUbicacion : formularioDatos}</div>
            <DialogFooter>
              <span className="mr-auto text-xs text-muted-foreground">Los cambios se aplican al borrador.</span>
              <DialogClose render={<Button />}>Listo</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <div className={cn("grid gap-4", conversando
        ? ["min-h-0 flex-1 grid-rows-[minmax(0,1fr)]", !oculta && "lg:grid-cols-[minmax(0,1.85fr)_minmax(19rem,1fr)]"]
        : "items-start lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className={cn("flex min-w-0 flex-col gap-3", conversando && "min-h-0", conversando && movil && "max-lg:hidden")}>
        {!proyectoId && (conversando || mostrarLector) && (
          <div hidden={!mostrarLector} className="min-w-0 shrink-0">
          <LectorExpediente
            soltarRef={soltarRef}
            bloqueado={Boolean(turno) || pendiente}
            compacto={conversando}
            onOcultar={conversando ? () => setAdjuntar(false) : undefined}
            modalAbierto={modalExpediente}
            onModalAbiertoChange={setModalExpediente}
            onLeido={conversando ? (dudas) => preguntar(undefined, dudas) : undefined}
            archivos={archivosHugo}
            correoDrive={correoDrive}
            pickerDriveDisponible={pickerDriveDisponible}
            carpetaDrive={carpetaDrive}
            onCarpetaDrive={setCarpetaDrive}
            onArchivos={setArchivosHugo}
            onLeyendo={(leyendo) => {
              setLeyendoHugo(leyendo);
              if (leyendo) {
                if (!lecturaAnimacionRef.current) {
                  lecturaAnimacionRef.current = { clave: crypto.randomUUID(), antes: datosRef.current };
                }
              } else {
                const lectura = lecturaAnimacionRef.current;
                lecturaAnimacionRef.current = null;
                if (lectura) {
                  setAnimacionFicha((actual) =>
                    actual?.fuente.clave === lectura.clave
                      ? { ...actual, fuente: { ...actual.fuente, final: true, confirmada: true } }
                      : actual,
                  );
                }
              }
            }}
            onInicio={() => setPropuestas([])}
            onCampo={recibirDeHugo}
            propuestas={propuestas}
            onUsarPropuesta={(p) => {
              setAnimacionFicha(null);
              ponerDeHugo(p.campo, p.valor, p.fuente);
              setPropuestas((lista) => lista.filter((x) => x.campo !== p.campo));
            }}
            onDescartarPropuesta={(p) => setPropuestas((lista) => lista.filter((x) => x.campo !== p.campo))}
          />
          </div>
        )}
        {conversando && usuarioId && (
          <Conversacion mensajes={mensajes} turno={turno} usuarioId={usuarioId}
            fichaLista={fichaLista}
            soltar={(transferencia) => {
              setAdjuntar(true);
              soltarRef.current?.(transferencia);
            }}
            panel={<>
              <button type="button" onClick={() => setMovil(true)} className="text-sm font-medium lg:hidden">Ver ficha</button>
              <button type="button" aria-expanded={!oculta} onClick={() => setOculta(!oculta)}
                className="hidden items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground lg:flex">
                <PanelRight size={16} /> {oculta ? "Mostrar ficha" : "Ocultar ficha"}
              </button>
            </>}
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
            {formularioDatos}
          </Step>

          <Step title="Ubicación">
            {formularioUbicacion}
          </Step>

          <Step title="Expediente">
            {proyectoId && (
              <PasoExpediente
                proyectoId={proyectoId}
                documentos={documentos}
                carpetaDrive={carpetaVinculada}
                sincronizandoDrive={sincronizandoDrive}
                onSubido={(d) => setDocumentos((lista) => [...lista, d])}
                onQuitado={(id) => setDocumentos((lista) => lista.filter((item) => item.id !== id))}
              />
            )}
          </Step>

          <Step title={datos.estado === "expediente" ? "Evaluar" : "Confirmar"}>
            <PasoEvaluar
              evaluaAlTerminar={evaluaAlTerminar}
              ideaAlTerminar={ideaAlTerminar}
              datos={datos}
              proyectoId={proyectoId}
              documentos={documentos}
              carpetaDrive={carpetaVinculada}
              sincronizandoDrive={sincronizandoDrive}
              entidadNacional={entidadNacional}
              onGestionarDocumentos={() => setPaso(PASO_EXPEDIENTE)}
            />
          </Step>
        </Stepper>}
        {errorGeneral && <p className="text-sm text-destructive">{errorGeneral}</p>}
      </div>

      <aside
        className={cn(
          conversando ? ["flex min-h-0 flex-col", oculta && "lg:hidden", !movil && "max-lg:hidden"] : "space-y-4 lg:sticky lg:top-4",
        )}
      >
        {conversando && <button type="button" className="mb-2 flex items-center gap-2 text-sm lg:hidden" onClick={() => setMovil(false)}>
          <ArrowLeft size={16} /> Volver a Hugo
        </button>}
        <ResumenProyecto
          datos={datos}
          documentos={documentos.length + archivosHugo.length + (carpetaDrive?.archivos ?? 0)}
          onVerDocumentos={!proyectoId && (archivosHugo.length > 0 || Boolean(carpetaDrive)) ? () => setModalExpediente(true) : undefined}
          entidadNacional={entidadNacional}
          marcas={conversando ? marcas : undefined}
          sugerencia={nombreSugerido ? { nombre: nombreSugerido, usar: () => cambiar("nombre")(nombreSugerido) } : undefined}
          editar={conversando ? (campo) => { setAnimacionFicha(null); setEditar(campo); } : undefined}
          consultar={(etiqueta) => {
            setMovil(false);
            preguntar(`Ayúdame a definir este dato de la ficha: ${etiqueta}.`);
          }}
          ocupado={ocupado}
          edicion={edicionFicha}
          datosAntes={animacionFicha?.antes}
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
