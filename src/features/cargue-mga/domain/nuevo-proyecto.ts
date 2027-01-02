import type { ModeloMga } from "@/db/schema/modelos-mga";
import { territoriosDe, type Cobertura } from "@/features/catalogos/territorios";

/**
 * La pantalla «Nuevo proyecto» de la MGA Web. Sale de la ficha, sin esperar el
 * modelo ni el presupuesto: un proyecto se crea en la MGA antes de tenerlos.
 * Lo que Hugo no sabe queda en null y `faltan` lo dice. Listas vistas en
 * `docs/referencia/formularios-mga-web.md`.
 */
export type NuevoProyectoCargue = {
  proceso: string | null;
  objeto: string | null;
  /** Municipio null: todo el departamento. */
  localizaciones: { region: string; departamento: string; municipio: string | null }[];
  tipoInversion: string;
  tipologia: string;
  producto: { codigo: string; nombre: string } | null;
  faltan: string[];
};

export type FichaCargue = Cobertura & { nombre: string };

/** Las dos líneas entran igual: bienes y servicios, con inversión territorial. */
const TIPO_INVERSION = "Territorial";
const TIPOLOGIA = "A - PIIP - Bienes y Servicios";
const MAX_OBJETO = 1000;

/** La lista Proceso, escrita como en la MGA. */
const PROCESOS =
  "Actualización,Adecuación,Administración,Adquisición,Alfabetización,Ampliación,Análisis,Aplicación,Aportes,Apoyo,Aprovechamiento,Asesoria,Asistencia,Capacitación,Capitalización,Caracterización,Cofinanciación,Compromiso,Conformación,Conservación,Consolidación,Construcción,Contribución,Control,Demarcación,Desarrollo,Descontaminación,Diagnostico,Difusión,Diseño,Distribución,Divulgación,Dotación,Edición,Elaboración,Erradicación,Estudio,Estudios,Experimentación,Exploración,Explotación,Extensión,Forestación,Formación,Formulación,Fortalecimiento,Generación,Habilitación,Humanización,Identificación,Implantación,Implementación,Incorporación,Incremento,Indemnización,Innovación,Instalación,Integración,Inventario,Inversiones,Investigación,Levantamiento,Mantenimiento,Mejoramiento,Modernización,Nacionalización,Normalización,Optimización,Ordenamiento,Pavimentación,Prestación,Prevención,Privatización,Producción,Programación,Protección,Reconciliación,Reconstrucción,Recopilación,Recreación,Recuperación,Reforestación,Rehabilitación,Reintegración,Remodelación,Renovación,Reparación,Reposición,Restauración,Restitución,Restructuración,Revisión,Saneamiento,Satisfacción,Servicio,Sistematización,Subsidio,Suministro,Sustitución,Titulación,Transformación,Traslado".split(
    ",",
  );

/** Qué departamentos ofrece cada región de la MGA, con el nombre que les da Hugo. */
const REGIONES: Record<string, readonly string[]> = {
  Amazonas: ["Amazonas", "Caquetá", "Guainía", "Guaviare", "Putumayo", "Vaupés"],
  Andina: ["Antioquia", "Boyacá", "Caldas", "Cundinamarca", "Huila", "Norte de Santander", "Quindío", "Risaralda", "Santander", "Tolima"],
  Caribe: ["Atlántico", "Bolívar", "Cesar", "Córdoba", "La Guajira", "Magdalena", "Sucre"],
  Insular: ["Archipiélago de San Andrés, Providencia y Santa Catalina"],
  Orinoquía: ["Arauca", "Casanare", "Meta", "Vichada"],
  Pacífico: ["Cauca", "Chocó", "Nariño", "Valle del Cauca"],
};
const BOGOTA = "Bogotá, D.C.";

/** Sin tildes ni mayúsculas y con el mismo largo, para cortar el original por la misma posición. */
const plano = (texto: string) => [...texto].map((c) => c.normalize("NFD")[0].toLowerCase()).join("");

/**
 * El nombre sin la localización del final: la MGA la agrega sola y quedaría dos
 * veces. Solo se quita si empieza por «en» o dice municipio o departamento, y
 * si todo lo que sigue son lugares del proyecto. Así no se recorta el nombre
 * de una institución que se llama como el municipio.
 */
function sinLocalizacion(nombre: string, lugares: readonly string[]): string {
  if (lugares.length === 0) return nombre;
  const nombres = [...new Set(lugares.map(plano))].sort((a, b) => b.length - a.length).map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const tipo = "(?:los |el )?(?:municipios?|departamentos?) (?:de |del )?";
  const lugar = `(?:${tipo})?(?:${nombres.join("|")})`;
  const inicio = `(?:,? en (?:${tipo})?|,? (?:de |del )?${tipo})(?:${nombres.join("|")})`;
  const corte = plano(nombre).search(new RegExp(`${inicio}(?:(?:,? y |, ?| - | )(?:en |de |del )?${lugar})*[\\s.,]*$`));
  return corte < 0 ? nombre : nombre.slice(0, corte);
}

function partirNombre(original: string, lugares: readonly string[]): Pick<NuevoProyectoCargue, "proceso" | "objeto" | "faltan"> {
  const nombre = original.normalize("NFC").replace(/\s+/g, " ").trim();
  const primera = nombre.match(/^\p{L}+/u)?.[0] ?? "";
  const proceso = PROCESOS.find((p) => plano(p) === plano(primera)) ?? null;
  if (!proceso) {
    return { proceso, objeto: null, faltan: ["El nombre del proyecto en Hugo no empieza por un proceso de la MGA, como Dotación o Mejoramiento. Cámbialo en Hugo o escribe el proceso y el objeto en la MGA."] };
  }
  const objeto = sinLocalizacion(nombre, lugares).slice(primera.length).replace(/^[\s,:]+|[\s.,]+$/g, "");
  if (!objeto) return { proceso, objeto: null, faltan: ["El nombre del proyecto en Hugo no dice el objeto."] };
  if (/["'“”‘’°′″]/.test(objeto)) return { proceso, objeto: null, faltan: ["El nombre del proyecto lleva comillas o símbolos de grados, y la MGA no los recibe bien. Cámbialo en Hugo."] };
  if (objeto.length > MAX_OBJETO) return { proceso, objeto: null, faltan: [`El objeto tiene ${objeto.length} caracteres y la MGA recibe ${MAX_OBJETO}.`] };
  return { proceso, objeto, faltan: [] };
}

function localizar(ficha: Cobertura): Pick<NuevoProyectoCargue, "localizaciones" | "faltan"> {
  const territorios = territoriosDe(ficha);
  if (territorios.length === 0) return { localizaciones: [], faltan: ["La ficha del proyecto no dice el departamento."] };
  const faltan: string[] = [];
  const localizaciones = territorios.flatMap(({ departamento, municipios }) => {
    // Para la MGA Bogotá es un municipio de Cundinamarca.
    if (departamento === BOGOTA) return [{ region: "Andina", departamento: "Cundinamarca", municipio: BOGOTA }];
    const region = Object.keys(REGIONES).find((r) => REGIONES[r].includes(departamento));
    if (!region) {
      faltan.push(`La MGA no tiene el departamento «${departamento}». Revísalo en la ficha.`);
      return [];
    }
    const cuales = municipios.length > 0 ? [...new Set(municipios)] : [null];
    return cuales.map((municipio) => ({ region, departamento, municipio }));
  });
  return { localizaciones, faltan };
}

function productoPrincipal(modelo: ModeloMga | null): Pick<NuevoProyectoCargue, "producto" | "faltan"> {
  const sin = (motivo: string) => ({ producto: null, faltan: [motivo] });
  const productos = modelo?.preparacion.productos ?? [];
  if (productos.length === 0) return sin("Hugo sabrá el producto principal cuando arme el modelo MGA. Mientras tanto, escógelo en la MGA.");
  const principal = productos.find((p) => p.principal) ?? (productos.length === 1 ? productos[0] : null);
  if (!principal) return sin("El modelo MGA tiene varios productos y falta elegir el principal.");
  if (!/^\d{7}$/.test(principal.codigoDnp ?? "")) return sin(`El producto «${principal.nombre}» no tiene su código del DNP en el modelo MGA.`);
  return { producto: { codigo: principal.codigoDnp!, nombre: principal.nombre }, faltan: [] };
}

export function armarNuevoProyecto(ficha: FichaCargue, modelo: ModeloMga | null): NuevoProyectoCargue {
  const lugares = territoriosDe(ficha).flatMap((t) => [t.departamento, ...t.municipios]);
  const nombre = partirNombre(ficha.nombre, lugares);
  const donde = localizar(ficha);
  const principal = productoPrincipal(modelo);
  return {
    proceso: nombre.proceso,
    objeto: nombre.objeto,
    localizaciones: donde.localizaciones,
    tipoInversion: TIPO_INVERSION,
    tipologia: TIPOLOGIA,
    producto: principal.producto,
    faltan: [...nombre.faltan, ...donde.faltan, ...principal.faltan],
  };
}
