"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { z } from "zod";
import { AlertTriangle } from "lucide-react";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, TipoIntervencion } from "@/db/schema";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Step, Stepper } from "@/components/ui/stepper";
import { olvidarRutaActual } from "@/components/layout/volver";
import { actualizarProyecto, crearProyecto } from "../actions";
import { IconoDocumento } from "./icono-documento";
import { SubirDocumentos } from "./subir-documentos";
import { entidadesDe, municipiosDe, NOMBRES_DEPARTAMENTOS } from "../divipola";
import { claveCatalogo, type ClaveCatalogo } from "../catalogo";
import { avisoFase, FASES, FASES_PROYECTO } from "../fases";
import { entidadNacionalCompetente, lineaPorNombre, lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "../lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "../modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "../opciones-vinculacion";
import { camposProyectoSchema, crearProyectoSchema } from "../schemas";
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
 */

/** Modalidad, opción, fase, línea y tipo de intervención empiezan vacíos: el esquema los exige al validar. */
type Datos = Omit<z.input<typeof crearProyectoSchema>, "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion"> & {
  modalidad: Modalidad | "";
  opcion: OpcionVinculacion | "";
  fase: FaseProyecto | "";
  lineaInversion: LineaInversion | "";
  tipoIntervencion: TipoIntervencion | "";
};
type Campo = keyof Datos;
type Errores = Partial<Record<string, string[]>>;

const PASO_DATOS = camposProyectoSchema.pick({
  nombre: true,
  bpin: true,
  modalidad: true,
  opcion: true,
  fase: true,
  lineaInversion: true,
  tipoIntervencion: true,
  descripcion: true,
});
/** Opción para una entidad que no sale de la ubicación (nacional, resguardo...). */
const OTRA_ENTIDAD = "Otra entidad";
const PASO_EXPEDIENTE = 3;

const VACIO: Datos = {
  nombre: "",
  bpin: "",
  entidad: "",
  departamento: "",
  municipio: "",
  descripcion: "",
  modalidad: "",
  opcion: "",
  fase: "",
  lineaInversion: "",
  tipoIntervencion: "",
};

/** `requisitos` trae el panel de cada catálogo (modalidad, opción y fase), cargado en el servidor. */
export function AsistenteProyecto({
  requisitos,
  evaluarProyecto,
}: {
  requisitos: Record<ClaveCatalogo, ReactNode>;
  evaluarProyecto: (proyectoId: string) => Promise<void>;
}) {
  const router = useRouter();
  const [paso, setPaso] = useState(1);
  const [datos, setDatos] = useState(VACIO);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(null);
  /** Datos tal como quedaron en la BD, para no guardar si nada cambió. */
  const [guardados, setGuardados] = useState<Datos | null>(null);
  const [documentos, setDocumentos] = useState<{ nombre: string; tamanoBytes: number }[]>([]);
  const [pendiente, iniciar] = useTransition();
  /** La entidad se escribe a mano en lugar de elegirse de la ubicación. */
  const [otraEntidad, setOtraEntidad] = useState(false);

  const hayCambios = !guardados || JSON.stringify(guardados) !== JSON.stringify(datos);

  /** Quita el error de los campos tocados: ya no describe lo que hay escrito. */
  const limpiarErrores = (...campos: Campo[]) =>
    setErrores((e) => (campos.some((c) => e[c]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k as Campo))) : e));

  const cambiar = (campo: Campo) => (valor: string) => {
    setDatos((d) => ({ ...d, [campo]: valor }));
    limpiarErrores(campo);
  };

  /** Cambia la modalidad o la opción y suelta la línea de inversión si ya no la admiten. */
  function cambiarAdmision(cambio: { modalidad: Modalidad } | { opcion: OpcionVinculacion }) {
    setDatos((d) => {
      const nuevo = { ...d, ...cambio };
      const admitida =
        !nuevo.lineaInversion || !nuevo.modalidad || !nuevo.opcion || lineasAdmitidas(nuevo.modalidad, nuevo.opcion).includes(nuevo.lineaInversion);
      return admitida ? nuevo : { ...nuevo, lineaInversion: "" };
    });
    limpiarErrores(...(Object.keys(cambio) as Campo[]));
  }

  /** Cambia la ubicación y suelta la entidad elegida si ya no corresponde a ella. */
  function cambiarUbicacion(cambio: Pick<Datos, "departamento" | "municipio">) {
    setDatos((d) => {
      const nuevo = { ...d, ...cambio };
      const vigente = otraEntidad || entidadesDe(nuevo.departamento, nuevo.municipio).includes(d.entidad);
      return vigente ? nuevo : { ...nuevo, entidad: "" };
    });
    limpiarErrores("departamento", "municipio");
  }

  function elegirEntidad(valor: string) {
    const otra = valor === OTRA_ENTIDAD;
    setOtraEntidad(otra);
    cambiar("entidad")(otra ? "" : valor);
  }

  const validar = (esquema: z.ZodType) => {
    const r = esquema.safeParse(datos);
    setErrores(r.success ? {} : z.flattenError(r.error).fieldErrors);
    return r.success;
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
            return;
          }
          setProyectoId(r.id);
          setGuardados(datos);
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

  const textoPaso2 = proyectoId
    ? pendiente ? "Guardando…" : "Guardar cambios"
    : pendiente ? "Creando…" : "Crear proyecto";
  const textoSiguiente = paso === 2 ? textoPaso2 : "Continuar";
  const textoFinal = pendiente ? "Enviando…" : documentos.length > 0 ? "Evaluar completitud" : "Ir al proyecto";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3">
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
            <div className="space-y-4">
              <CampoTarjetas
                nombre="modalidad"
                etiqueta="Modalidad"
                opciones={MODALIDADES.map((m) => ({ valor: m, ...MODALIDADES_PROYECTO[m] }))}
                valor={datos.modalidad}
                onCambio={(modalidad) => cambiarAdmision({ modalidad })}
                errores={errores.modalidad}
                className="sm:grid-cols-2"
              />
              <div className="grid gap-4 lg:grid-cols-2">
                <CampoTarjetas
                  nombre="opcion"
                  etiqueta="Opción de vinculación"
                  opciones={OPCIONES.map((o) => ({ valor: o, ...OPCIONES_VINCULACION[o] }))}
                  valor={datos.opcion}
                  onCambio={(opcion) => cambiarAdmision({ opcion })}
                  errores={errores.opcion}
                  className="grid-cols-2"
                />
                <CampoTarjetas
                  nombre="fase"
                  etiqueta="Fase"
                  opciones={FASES.map((f) => ({ valor: f, ...FASES_PROYECTO[f] }))}
                  valor={datos.fase}
                  onCambio={cambiar("fase")}
                  errores={errores.fase}
                  className="grid-cols-2"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                <CampoTexto
                  id="nombre"
                  etiqueta="Nombre del proyecto"
                  placeholder="Ej. Dotación de mobiliario escolar para sedes educativas rurales de Tumaco"
                  valor={datos.nombre}
                  onCambio={cambiar("nombre")}
                  errores={errores.nombre}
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
                />
              </div>
              <CampoSeleccion
                id="lineaInversion"
                etiqueta="Línea de inversión"
                placeholder={datos.modalidad && datos.opcion ? "Elige la línea de inversión" : "Elige primero la modalidad y la opción"}
                opciones={datos.modalidad && datos.opcion ? lineasAdmitidas(datos.modalidad, datos.opcion).map((l) => NOMBRES_LINEA_INVERSION[l]) : []}
                valor={datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : ""}
                onCambio={(v) => cambiar("lineaInversion")(lineaPorNombre(v) ?? "")}
                errores={errores.lineaInversion}
                deshabilitado={!datos.modalidad || !datos.opcion}
              />
              <CampoTarjetas
                nombre="tipoIntervencion"
                etiqueta="Tipo de intervención"
                opciones={TIPOS.map((t) => ({ valor: t, ...TIPOS_INTERVENCION[t] }))}
                valor={datos.tipoIntervencion}
                onCambio={cambiar("tipoIntervencion")}
                errores={errores.tipoIntervencion}
                className="sm:grid-cols-3"
              />
              <AvisoFase aviso={avisoFase(datos)} onFactibilidad={() => cambiar("fase")("factibilidad")} />
              <div className="space-y-1">
                <label htmlFor="descripcion" className="text-sm font-medium">Descripción</label>
                <textarea
                  id="descripcion"
                  rows={4}
                  value={datos.descripcion}
                  onChange={(e) => cambiar("descripcion")(e.target.value)}
                  className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            </div>
          </Step>

          <Step title="Ubicación">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoSeleccion
                  id="departamento"
                  etiqueta="Departamento"
                  placeholder="Elige un departamento"
                  opciones={NOMBRES_DEPARTAMENTOS}
                  valor={datos.departamento}
                  // El municipio depende del departamento: al cambiarlo se limpia.
                  onCambio={(v) => v !== datos.departamento && cambiarUbicacion({ departamento: v, municipio: "" })}
                  errores={errores.departamento}
                />
                <CampoSeleccion
                  id="municipio"
                  etiqueta="Municipio"
                  placeholder={datos.departamento ? "Elige un municipio" : "Elige primero el departamento"}
                  opciones={municipiosDe(datos.departamento)}
                  valor={datos.municipio}
                  onCambio={(v) => cambiarUbicacion({ departamento: datos.departamento, municipio: v })}
                  errores={errores.municipio}
                  deshabilitado={!datos.departamento}
                />
              </div>
              <CampoSeleccion
                id="entidad"
                etiqueta="Entidad territorial"
                placeholder={datos.departamento ? "Elige la entidad" : "Elige primero el departamento"}
                opciones={[...entidadesDe(datos.departamento, datos.municipio), OTRA_ENTIDAD]}
                valor={otraEntidad ? OTRA_ENTIDAD : datos.entidad}
                onCambio={elegirEntidad}
                errores={otraEntidad ? undefined : errores.entidad}
              />
              {otraEntidad && (
                <CampoTexto
                  id="entidad-otra"
                  etiqueta="Nombre de la entidad"
                  placeholder="Ministerio de Vivienda"
                  valor={datos.entidad}
                  onCambio={cambiar("entidad")}
                  errores={errores.entidad}
                />
              )}
            </div>
          </Step>

          <Step title="Expediente">
            {proyectoId && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Sube los documentos del expediente. También puedes hacerlo después desde el proyecto.
                </p>
                <SubirDocumentos proyectoId={proyectoId} onSubido={(d) => setDocumentos((lista) => [...lista, d])} />
                <ListaDocumentos documentos={documentos} />
              </div>
            )}
          </Step>

          <Step title="Evaluar">
            <div className="space-y-4 text-sm">
              <div>
                <p className="font-medium">{datos.nombre}</p>
                <p className="flex flex-wrap gap-x-3 text-muted-foreground">
                  <span>{datos.entidad}</span>
                  {datos.municipio && <span>{datos.municipio}</span>}
                  {datos.departamento && <span>{datos.departamento}</span>}
                </p>
              </div>
              <ListaDocumentos documentos={documentos} />
              <p className="text-muted-foreground">
                {documentos.length > 0
                  ? "Al continuar se evalúa la completitud del expediente y se abre el proyecto."
                  : "Aún no hay documentos. Puedes subirlos y evaluar desde el proyecto."}
              </p>
            </div>
          </Step>
        </Stepper>
        {errorGeneral && <p className="text-sm text-destructive">{errorGeneral}</p>}
      </div>
      <aside className="space-y-4 lg:sticky lg:top-0">
        <Resumen datos={datos} documentos={documentos.length} />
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

/** Lo que lleva el proyecto hasta ahora, para no perderlo de vista entre pasos. */
function Resumen({ datos, documentos }: { datos: Datos; documentos: number }) {
  const ubicacion = [datos.municipio, datos.departamento].filter(Boolean).join(", ");
  const filas: [string, string | undefined][] = [
    ["Modalidad", datos.modalidad ? MODALIDADES_PROYECTO[datos.modalidad].nombre : undefined],
    ["Opción", datos.opcion ? OPCIONES_VINCULACION[datos.opcion].nombre : undefined],
    ["Fase", datos.fase ? FASES_PROYECTO[datos.fase].nombre : undefined],
    ["Nombre", datos.nombre],
    ["Línea", datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : undefined],
    ["Intervención", datos.tipoIntervencion ? TIPOS_INTERVENCION[datos.tipoIntervencion].nombre : undefined],
    ["BPIN", datos.bpin],
    ["Entidad territorial", datos.entidad],
    ["Entidad nacional", datos.modalidad && datos.lineaInversion ? entidadNacionalCompetente(datos.modalidad, datos.lineaInversion) : undefined],
    ["Ubicación", ubicacion],
    ["Documentos", documentos > 0 ? String(documentos) : undefined],
  ];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <h2 className="text-xs font-medium text-slate-600 dark:text-slate-300">Resumen</h2>
      <dl className="space-y-2 text-sm">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3">
            <dt className="text-slate-500 dark:text-slate-400">{etiqueta}</dt>
            <dd className={valor?.trim() ? "break-words text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500"}>
              {valor?.trim() || "Sin definir"}
            </dd>
          </div>
        ))}
      </dl>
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
 * Opciones excluyentes como tarjetas con nombre y descripción. La modalidad va
 * primero en el paso porque clasifica el proyecto: decide qué requisitos se le
 * exigen y con qué normativa lo evalúa la IA.
 */
function CampoTarjetas<T extends string>({
  nombre,
  etiqueta,
  opciones,
  valor,
  onCambio,
  errores,
  className,
}: {
  nombre: string;
  etiqueta: string;
  opciones: { valor: T; nombre: string; descripcion: string }[];
  valor: T | "";
  onCambio: (valor: T) => void;
  errores?: string[];
  /** Columnas de la cuadrícula. */
  className?: string;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-sm font-medium">{etiqueta}</legend>
      <div role="radiogroup" aria-invalid={errores ? true : undefined} className={`grid gap-3 ${className ?? ""}`}>
        {opciones.map((o) => {
          const elegida = valor === o.valor;
          return (
            <label
              key={o.valor}
              className={`cursor-pointer rounded-lg border p-3 text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 ${
                elegida
                  ? "border-azul-marca bg-azul-marca/5 dark:border-azul-claro-marca dark:bg-azul-claro-marca/10"
                  : errores
                    ? "border-destructive"
                    : "border-input hover:bg-slate-50 dark:hover:bg-white/5"
              }`}
            >
              <input type="radio" name={nombre} value={o.valor} checked={elegida} onChange={() => onCambio(o.valor)} className="sr-only" />
              <span className="block font-medium text-slate-900 dark:text-slate-100">{o.nombre}</span>
              <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{o.descripcion}</span>
            </label>
          );
        })}
      </div>
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </fieldset>
  );
}

function CampoTexto({
  id,
  etiqueta,
  valor,
  onCambio,
  errores,
  placeholder,
  inputMode,
  maxLength,
}: {
  id: string;
  etiqueta: string;
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  inputMode?: "numeric";
  maxLength?: number;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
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
}: {
  id: string;
  etiqueta: string;
  opciones: readonly string[];
  valor: string | undefined;
  onCambio: (valor: string) => void;
  errores?: string[];
  placeholder?: string;
  deshabilitado?: boolean;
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
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
    </div>
  );
}

function ListaDocumentos({ documentos }: { documentos: { nombre: string; tamanoBytes: number }[] }) {
  if (documentos.length === 0) return null;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
      {documentos.map((d, i) => (
        <li key={`${i}-${d.nombre}`} className="flex items-center gap-x-3 px-3 py-2">
          <IconoDocumento nombre={d.nombre} />
          <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
          <span className="shrink-0 text-muted-foreground">{formatoTamano(d.tamanoBytes)}</span>
        </li>
      ))}
    </ul>
  );
}
