import { AlertTriangle, Building2, Info } from "lucide-react";
import type { Modalidad, OpcionVinculacion } from "@/db/schema";
import { ESTADOS_INICIALES, ETAPAS_INICIALES } from "../../domain/estados";
import { avisoFase, FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { lineaPorNombre, lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES, ORIGENES_PROYECTO } from "@/features/catalogos/origenes";
import { TIPOLOGIAS, tipologiaPorNombre, tipologiasDe } from "@/features/catalogos/tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { CampoSeleccion, CampoTarjetas, CampoTexto, MarcaHugo } from "./campos";
import type { CamposAsistente } from "./formulario";

const MAX_DESCRIPCION = 5000;

export function PasoDatos({
  datos,
  errores,
  marcas,
  cambiar,
  cambiarAdmision,
  avisoLinea,
  entidadNacional,
}: CamposAsistente & {
  cambiarAdmision: (cambio: { modalidad: Modalidad } | { opcion: OpcionVinculacion }) => void;
  avisoLinea: string | null;
  entidadNacional: string | undefined;
}) {
  const longitudDescripcion = (datos.descripcion ?? "").length;
  const ideacion = datos.estado === "ideacion";

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">1. Punto de partida</h2>
          <p className="text-xs text-muted-foreground">En qué etapa va el proyecto y de dónde viene. Define dónde aparece en el tablero.</p>
        </div>

        <CampoTarjetas
          nombre="estado"
          etiqueta="Etapa"
          opciones={ESTADOS_INICIALES.map((e) => ({ valor: e, ...ETAPAS_INICIALES[e] }))}
          valor={datos.estado}
          onCambio={cambiar("estado")}
          errores={errores.estado}
          className="sm:grid-cols-3"
        />

        <CampoTarjetas
          nombre="origen"
          etiqueta="Origen"
          opciones={ORIGENES.map((o) => ({ valor: o, ...ORIGENES_PROYECTO[o] }))}
          valor={datos.origen}
          onCambio={cambiar("origen")}
          errores={errores.origen}
          className="sm:grid-cols-2"
        />

        {datos.origen === "externo" && (
          <CampoTexto
            id="formuladoPor"
            etiqueta="Quién lo formuló (opcional)"
            placeholder="Ej. Secretaría de Planeación de Risaralda"
            maxLength={200}
            valor={datos.formuladoPor}
            onCambio={cambiar("formuladoPor")}
            errores={errores.formuladoPor}
          />
        )}
      </section>

      {!datos.estado ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-sm text-muted-foreground dark:border-white/15">
          Elige la etapa para ver qué datos pide el proyecto.
        </p>
      ) : ideacion ? (
        <section className="space-y-2 border-t border-border/70 pt-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Clasificación normativa</h2>
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
            <Info size={14} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
            En ideación aún no hace falta. La modalidad, la opción, la fase de presentación y la línea se eligen al pasar el proyecto a
            Estructuración, antes de que Hugo evalúe el expediente.
          </p>
        </section>
      ) : (
        <section className="space-y-4 border-t border-border/70 pt-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. Clasificación normativa</h2>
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
            etiqueta="Fase de presentación"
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
      )}

      {datos.estado && (

        <section className="space-y-4 border-t border-border/70 pt-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">3. Identificación del proyecto</h2>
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
                {ideacion ? "Necesidad o problema que atiende" : "Descripción (opcional)"}
              </label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {longitudDescripcion} / {MAX_DESCRIPCION}
              </span>
            </div>
            <textarea
              id="descripcion"
              rows={4}
              maxLength={MAX_DESCRIPCION}
              placeholder={
                ideacion
                  ? "Ej. Las sedes rurales de Mistrató no tienen computadores y los estudiantes no practican lo que ven en clase"
                  : "Ej. Alcance general, población beneficiaria o necesidad que atiende el proyecto"
              }
              aria-invalid={errores.descripcion ? true : undefined}
              value={datos.descripcion}
              onChange={(e) => cambiar("descripcion")(e.target.value)}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
            {errores.descripcion?.map((e) => (
              <p key={e} className="text-sm text-destructive">{e}</p>
            ))}
            <MarcaHugo fuente={marcas.descripcion} />
          </div>
        </section>
      )}
    </div>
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
