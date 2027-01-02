/**
 * Reglas de estructura que el build hace cumplir, para que no dependan de la
 * memoria de nadie. Si una falla, lo normal es mover el código a su lugar;
 * cambiar las listas de este archivo es una decisión de diseño a propósito.
 *
 * Se lee el AST con TypeScript (no expresiones regulares sobre el texto) para
 * distinguir `import type`, que se borra al compilar y no acopla en ejecución.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SRC = path.join(RAIZ, "src");

/**
 * De qué otras features puede depender cada una. Toda carpeta nueva en
 * `src/features/` tiene que aparecer aquí. Mantenerlo acíclico: si dos
 * features se necesitan mutuamente, lo compartido va en una tercera o se
 * inyecta desde la página.
 */
const DEPENDENCIAS: Record<string, readonly string[]> = {
  auth: [],
  // Listas fijas de la normativa y del territorio (modalidades, opciones, fases,
  // líneas de inversión, tipologías, DIVIPOLA). No depende de nadie.
  catalogos: [],
  // Los documentos del proyecto: versiones, texto extraído, búsqueda, herramientas con
  // que Hugo los lee y carpeta de Google Drive. No conoce la feature proyectos.
  // Reconoce los que ya están en la biblioteca de referencia y guarda los que genera Hugo.
  expediente: ["conversaciones", "referencia"],
  // Qué cubre el proyecto según el equipo: sedes, componentes y cantidades, con el registro
  // de decisiones. Lee los libros del expediente, los municipios oficiales y si la ficha se
  // puede corregir. Hugo y el conector de Claude proponen, y una persona confirma.
  alcance: ["catalogos", "expediente", "proyectos"],
  // Ficha, estado, tablero, escritorio y asistente de creación, que lee los archivos
  // con las herramientas del expediente y consulta la biblioteca de referencia.
  // Al borrar un proyecto quita los documentos que Hugo generó en sus hilos.
  // Al radicar guarda una foto del modelo MGA.
  proyectos: ["catalogos", "conversaciones", "expediente", "mga", "referencia"],
  referencia: [],
  // Verifica que el proyecto exista, reutiliza el tipo del detalle del proyecto,
  // el texto extraído de los documentos, los catálogos y la biblioteca de referencia.
  // Lee el presupuesto y el cronograma que se armaron en Estructuración.
  // El alcance que confirmó el equipo decide de qué sedes se piden soportes.
  evaluaciones: ["alcance", "catalogos", "expediente", "presupuesto", "proyectos", "referencia"],
  // Hilos, mensajes, pasos de trabajo de Hugo y piezas de interfaz comunes a
  // los agentes y al panel de Hugo. No depende de nadie: la elección del modelo
  // vive en lib/ai.
  conversaciones: [],
  // Conversaciones con el asistente sobre el expediente de un proyecto o sobre
  // la cartera. Usa el texto extraído de los documentos, el detalle de los
  // proyectos, los catálogos y la biblioteca de referencia. El panel de Hugo
  // le presta su cabecera a los agentes de etapa.
  chat: ["catalogos", "conversaciones", "proyectos", "referencia"],
  // Agente de ideación: lee la ficha y el expediente del proyecto, completa el
  // asistente con la clasificación propuesta y usa la biblioteca de referencia.
  // Al aprobar la idea arma el modelo MGA.
  // El alcance que confirmó el equipo manda sobre las cifras de los documentos.
  ideacion: ["alcance", "catalogos", "conversaciones", "expediente", "mga", "proyectos", "referencia"],
  // Edición del catálogo de requisitos: las listas de la ART por modalidad,
  // opción y fase, con los documentos de la biblioteca de donde salen.
  requisitos: ["catalogos", "referencia"],
  // Consulta de los archivos originales de la ART. Filtra con los catálogos y
  // reutiliza el visor de texto de la pantalla de requisitos.
  biblioteca: ["catalogos", "referencia", "requisitos"],
  // Agente formulador: lee la ficha y el expediente del proyecto, usa la
  // biblioteca de referencia y arma el documento técnico en LaTeX. Las tablas,
  // los árboles y las cifras clave salen del modelo MGA y del presupuesto de
  // Estructuración, y la coherencia del modelo entra en la validación. Al
  // aprobar el documento guarda una foto del modelo.
  // La elegibilidad del proyecto entra en la validación como observación del código.
  formulacion: ["alcance", "catalogos", "elegibilidad", "evaluacion-economica", "expediente", "mga", "presupuesto", "proyectos", "referencia"],
  // Formatos de la ART que Hugo llena con la idea aprobada: lee la idea y la
  // ficha de ideación y descarga los originales de la biblioteca de referencia.
  // Al aprobar la idea arma el modelo MGA. No llena los certificados que ya
  // redacta la sección Certificados (su catálogo decide cuáles).
  // La cadena de valor de la plantilla MGA lleva los costos transversales del presupuesto,
  // y la carta su valor y su plazo. Cada formato se llena en su etapa, que sale de proyectos.
  // El archivo lleno se registra con expediente.
  formatos: ["alcance", "certificados", "expediente", "ideacion", "mga", "presupuesto", "proyectos", "referencia"],
  // Presupuesto y cronograma que Hugo arma en Estructuración: las cuentas de
  // la plantilla, las alertas de los Anexos 13 y 23 y lo que el equipo corrigió.
  // El agente lee el expediente y la biblioteca de referencia como el formulador.
  // Reparte el total en los productos del modelo MGA, con los costos transversales en el principal.
  presupuesto: ["alcance", "catalogos", "expediente", "mga", "proyectos", "referencia"],
  // Hilos de los agentes de Estructuración y Formulación: reutilizan los hilos
  // y las piezas de conversación, leen la ficha de la idea, el expediente, la
  // evaluación, el presupuesto y el documento técnico, lanzan sus corridas y
  // leen lo pendiente del proyecto con queFalta, de radicación. Leen y cambian
  // el modelo MGA en su sitio.
  // Proponen preparar el paquete de certificados y leen en qué va.
  agentes: ["alcance", "catalogos", "certificados", "conversaciones", "evaluacion-economica", "evaluaciones", "expediente", "formatos", "formulacion", "ideacion", "mga", "presupuesto", "proyectos", "radicacion", "referencia"],
  // Lo que Hugo aprende de proyectos aprobados de cada línea de inversión, con
  // aprobación del equipo. Lee los proyectos, las listas y el Anexo 1 de la
  // biblioteca de referencia. Las corridas de los agentes lo reciben desde Inngest.
  criterios: ["catalogos", "referencia"],
  // Certificados de la entidad territorial que Hugo redacta con el expediente
  // en cualquier etapa: lee la ficha y la idea aprobada, el presupuesto si
  // existe, el expediente con sus herramientas, la memoria del proyecto y la
  // biblioteca de referencia.
  // El alcance que confirmó el equipo decide qué sedes y cantidades van en el anexo.
  // El enlace a la carpeta Alcance usa las rutas del escritorio, que están en proyectos.
  certificados: ["alcance", "catalogos", "conversaciones", "expediente", "ideacion", "presupuesto", "proyectos", "referencia"],
  // Controles para declarar un proyecto listo para radicar: el dictamen de la
  // formulación y las alertas del presupuesto (la revisión de requisitos la lee
  // de la base). Mueve el proyecto con el cambio de estado de proyectos. Con
  // los mismos insumos arma queFalta, lo pendiente del proyecto entero.
  // Al declararlo listo guarda una foto del modelo MGA.
  // Con la elegibilidad y la coherencia del modelo MGA suma sus controles.
  // Los requisitos incumplidos dicen desde qué etapa se exigen (catalogos), y
  // registra las excepciones internas y las observaciones de la radicación.
  // queFalta dice qué cambios de alcance faltan por confirmar y qué se hizo con el anterior.
  radicacion: ["alcance", "catalogos", "elegibilidad", "evaluacion-economica", "expediente", "formulacion", "mga", "presupuesto", "proyectos"],
  // Si el proyecto cabe en su régimen por territorio y línea de inversión: reglas
  // puras sobre las tablas de catalogos (ZOMAC, PDET, DIVIPOLA, líneas admitidas).
  elegibilidad: ["catalogos"],
  // El proyecto de inversión como datos con la estructura de la MGA: identificación,
  // sitios y cadena de valor. Se arma desde la idea aprobada, los árboles de la
  // formulación y el presupuesto leyendo sus tablas, sin depender de esas features
  // (ideación, proyectos y radicación dependen de esta).
  mga: ["catalogos"],
  // La evaluación económica y la programación del modelo MGA: flujo, indicadores,
  // sensibilidad, financiación y regionalización, calculados con el modelo y el
  // presupuesto. Aparte de mga porque mga no puede depender de presupuesto.
  "evaluacion-economica": ["mga", "presupuesto"],
  // Lo que lee la extensión de Chrome que llena la MGA Web (`extension/`): arma el
  // archivo desde el modelo y el presupuesto, sin guardar nada. Ninguna depende de esta.
  "cargue-mga": ["catalogos", "evaluacion-economica"],
  // Conector de Claude: expone por MCP las herramientas de lectura de Hugo que ya
  // tienen estas features y lo que se ve en cada carpeta del escritorio. Escribe notas (un chat del
  // proyecto), propone cambios de alcance, entrega certificados y lanza la ideación
  // con el código de cada feature. Ninguna depende de esta.
  mcp: ["agentes", "alcance", "catalogos", "certificados", "chat", "conversaciones", "criterios", "elegibilidad", "evaluaciones", "expediente", "formatos", "formulacion", "ideacion", "mga", "presupuesto", "proyectos", "radicacion", "referencia", "requisitos"],
  // Lo nuevo de la app, contado al equipo al entrar: los textos van en el código y la
  // base guarda hasta dónde vio cada persona. El enlace de cada cambio usa las
  // carpetas del escritorio y los proyectos recientes.
  novedades: ["proyectos"],
  // El escritorio del proyecto: en qué va cada carpeta, con las reglas de la
  // feature dueña de su contenido. No escribe por su cuenta: para detener un
  // trabajo de Hugo usa la acción de su feature. Ninguna feature depende de esta:
  // las carpetas y sus rutas están en proyectos.
  escritorio: ["alcance", "certificados", "elegibilidad", "evaluacion-economica", "evaluaciones", "formatos", "formulacion", "ideacion", "mga", "presupuesto", "proyectos", "radicacion"],
};

/**
 * Qué feature escribe cada tabla. Leer una tabla ajena está permitido (los
 * agentes arman su contexto con todo el proyecto), pero escribirla no: las
 * reglas de guardado quedarían repetidas en cada sitio. Si otra feature
 * necesita guardar ahí, llama a la operación de la dueña, que puede recibir la
 * transacción (ver `expediente/data/registrar-documento-generado.ts`).
 */
const TABLAS: Record<string, readonly string[]> = {
  // `accesos` se llena a mano en la base (docs/operaciones/accesos.md).
  auth: ["accesos"],
  alcance: ["alcances", "cambiosAlcance"],
  agentes: ["adjuntosChat", "mensajesFase"],
  biblioteca: ["carpetasBiblioteca", "documentosBiblioteca", "parametrosEvaluacion", "seccionesBiblioteca", "sincronizacionesBiblioteca"],
  certificados: ["certificados", "planesCertificados"],
  chat: ["conversaciones", "mensajesChat"],
  conversaciones: ["hilos", "memoriaProyecto"],
  criterios: ["criteriosLinea", "propuestasCriterios"],
  evaluaciones: ["evaluaciones", "evaluacionVersiones", "resultadosRequisito"],
  expediente: ["archivosDrive", "carpetasDrive", "documentos", "fragmentosDocumento", "textosDocumento", "versionesDocumento"],
  formatos: ["formatosLlenados"],
  formulacion: ["formulaciones"],
  ideacion: ["avancesIdeacion", "ideaciones", "mensajesHilo"],
  mga: ["modelosMga", "versionesModeloMga"],
  novedades: ["novedadesVistas"],
  presupuesto: ["presupuestos"],
  proyectos: ["proyectos"],
  radicacion: ["excepcionesRadicacion", "observacionesRadicacion"],
  requisitos: ["requisitos"],
  // Los catálogos del DNP los carga `src/db/cargar-productos-dnp.ts`, que también usa el seed.
  db: ["catalogoIndicadoresDnp", "catalogoProductosDnp"],
};

/**
 * Escrituras en tablas ajenas que ya existían cuando se puso la regla. La lista
 * solo debería encogerse: agregar una es una decisión de diseño.
 */
const ESCRITURAS_AJENAS: Record<string, readonly string[]> = {
  // Hugo cambia varias fases en una sola transacción y la deshace igual.
  "src/features/agentes/data/cambiar-en-sitio.ts": ["formulaciones", "ideaciones", "modelosMga", "presupuestos", "resultadosRequisito"],
  "src/features/agentes/data/guardar-idea-del-turno.ts": ["ideaciones"],
  // Cada mensaje nuevo actualiza la fecha de su hilo.
  "src/features/agentes/data/agregar-mensaje-fase.ts": ["hilos"],
  "src/features/ideacion/data/agregar-mensaje-hilo.ts": ["hilos"],
  // La nota de Claude es un hilo del proyecto con sus dos mensajes.
  "src/features/mcp/data/guardar-nota.ts": ["hilos", "mensajesFase"],
  // Un cambio que se hizo en Claude entra como el de Hugo: con su mensaje, que es lo que se deshace.
  "src/features/mcp/data/guardar-cambio.ts": ["hilos", "mensajesFase"],
  // Confirmar el alcance cambia los municipios de la ficha en la misma transacción.
  "src/features/alcance/data/confirmar-cambio-alcance.ts": ["proyectos"],
  // Datos de la ficha que el equipo completa desde Certificados.
  "src/features/certificados/data/guardar-id-mga.ts": ["proyectos"],
  "src/features/certificados/data/guardar-modalidad.ts": ["proyectos"],
  // El estado del proyecto acompaña al de su evaluación.
  "src/features/evaluaciones/data/guardar-resultados.ts": ["proyectos"],
  "src/features/evaluaciones/data/marcar-en-curso.ts": ["proyectos"],
  "src/features/evaluaciones/data/marcar-fallida.ts": ["proyectos"],
  "src/features/evaluaciones/data/registrar-revision.ts": ["proyectos"],
  // Las sugerencias para el modelo se guardan con el texto de donde salen.
  "src/features/mga/data/descartar-sugerencia.ts": ["textosDocumento"],
  "src/features/mga/data/guardar-sugerencias.ts": ["textosDocumento"],
};

/**
 * Acciones de `src/features/auth/actions.ts` que son públicas por naturaleza
 * (inicio de sesión, registro y recuperación). Cualquier otra Server Action
 * exportada en cualquier feature debe llamar a `requireUser()`.
 */
const ACCIONES_PUBLICAS: Record<string, ReadonlySet<string>> = {
  "src/features/auth/actions.ts": new Set(["entrar", "registrarse", "recuperarContrasena"]),
};

/**
 * Route handlers sin sesión de usuario: los de autenticación y el de Inngest,
 * que valida la firma de cada llamada. Cualquier otro método HTTP exportado en
 * un `route.ts` debe llamar a `requireUser()`.
 */
const RUTAS_SIN_SESION: ReadonlySet<string> = new Set([
  "src/app/auth/callback/route.ts",
  "src/app/auth/confirm/route.ts",
  "src/app/auth/signout/route.ts",
  "src/app/api/inngest/route.ts",
  // El conector de Claude valida el token OAuth de cada llamada (features/mcp/server/autenticar.ts).
  "src/app/api/mcp/route.ts",
  "src/app/api/mcp/recurso/route.ts",
]);

/** Páginas y layouts que se ven sin sesión: el layout raíz y las pantallas de acceso. */
const PAGINAS_SIN_SESION: ReadonlySet<string> = new Set([
  "src/app/layout.tsx",
  "src/app/login/page.tsx",
  "src/app/login/recuperar/page.tsx",
  "src/app/login/registro/page.tsx",
]);
const METODOS_HTTP = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

/** Archivos `.ts`/`.tsx` permitidos dentro de `src/app/` (solo rutas y convenciones de Next.js). */
const ARCHIVOS_DE_RUTA = new Set([
  "page.tsx",
  "layout.tsx",
  "loading.tsx",
  "error.tsx",
  "global-error.tsx",
  "not-found.tsx",
  "template.tsx",
  "default.tsx",
  "route.ts",
  "route.test.ts",
  "opengraph-image.tsx",
  "twitter-image.tsx",
  "icon.tsx",
  "apple-icon.tsx",
  "robots.ts",
  "sitemap.ts",
  "manifest.ts",
]);

/**
 * Lo único que puede importar en ejecución un módulo de `data/`: el ORM,
 * nuestro cliente y esquema, validación y builtins sin red. Un SDK de un
 * tercero (IA, Inngest, Storage) va en `server/`.
 */
const PERMITIDOS_EN_DATA = ["server-only", "drizzle-orm", "zod", "src/db", "src/db/schema"];
/**
 * Lo que `domain/` puede ejecutar además de otros módulos de dominio: Zod, el
 * hash de Node, los catálogos fijos y utilidades de texto y de tipos de archivo
 * sin efectos. Si una regla necesita algo más (BD, red, IA, React), no es una
 * regla pura y va fuera de `domain/`.
 */
const PERMITIDOS_EN_DOMAIN = ["zod", "node:crypto"];
const DESTINOS_PUROS = [
  /^src\/features\/[^/]+\/domain\//,
  /^src\/features\/catalogos\//,
  /^src\/lib\/(url|formato|texto|citas-fuente|documento-alcance|hojas-calculo|libros|capas-mapa|detencion|dias-habiles)$/,
];
/** Paquetes de infraestructura permitidos solo en `src/db/` (cableado del pool), no directo en `data/`. */
const SOLO_EN_DB = ["postgres"];
const BUILTINS_CON_RED = new Set(["http", "https", "http2", "net", "tls", "dgram", "dns", "child_process"]);

/** Módulos fuera de features que deben empezar con `import "server-only"`. */
const SERVIDOR_EN_LIB = [
  "src/db/index.ts",
  "src/env.ts",
  "src/lib/auth.ts",
  "src/lib/rol-de-correo.ts",
  "src/lib/storage.ts",
  "src/lib/almacen/s3.ts",
  "src/lib/almacen/supabase.ts",
  "src/lib/telemetria/langfuse.ts",
  "src/lib/supabase/server.ts",
  "src/lib/supabase/admin.ts",
];

/* -------------------------------------------------------------------------- */

type Import = { especificador: string; destino: string | null; soloTipos: boolean };

function archivos(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

const rel = (abs: string) => path.relative(RAIZ, abs).split(path.sep).join("/");

/** Ruta del repo sin extensión (`src/features/x/data/y`) o null si es un paquete. */
function resolver(desde: string, especificador: string): string | null {
  if (especificador.startsWith("@/")) return `src/${especificador.slice(2)}`;
  if (especificador.startsWith(".")) {
    return rel(path.resolve(path.dirname(desde), especificador)).replace(/\.tsx?$/, "");
  }
  return null;
}

/** Resuelve una ruta del repo a su archivo `.ts`/`.tsx` real si existe, para poder seguirlo. */
function resolverArchivo(desde: string, especificador: string): string | null {
  const baseSinExt = resolver(desde, especificador);
  if (!baseSinExt) return null;
  const base = path.join(RAIZ, baseSinExt);
  for (const candidato of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(candidato) && statSync(candidato).isFile()) return candidato;
  }
  return null;
}

/** Cada archivo se analiza una sola vez: varias reglas recorren todo `src/`. */
const FUENTES = new Map<string, ts.SourceFile>();
function fuenteDe(archivo: string): ts.SourceFile {
  let fuente = FUENTES.get(archivo);
  if (!fuente) {
    fuente = ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest, true);
    FUENTES.set(archivo, fuente);
  }
  return fuente;
}

/**
 * Todas las formas de cargar un módulo, en orden de aparición: `import`,
 * `export … from`, `import()` dinámico, `typeof import()` y `require()`. Una
 * forma que no se lee es una salida que no se vigila.
 */
function imports(archivo: string): Import[] {
  const lista: Import[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isCallExpression(nodo) &&
      (nodo.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(nodo.expression) && nodo.expression.text === "require")) &&
      nodo.arguments[0] &&
      ts.isStringLiteralLike(nodo.arguments[0])
    ) {
      const especificador = nodo.arguments[0].text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos: false });
    } else if (
      ts.isImportTypeNode(nodo) &&
      ts.isLiteralTypeNode(nodo.argument) &&
      ts.isStringLiteral(nodo.argument.literal)
    ) {
      const especificador = nodo.argument.literal.text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos: true });
    } else if (
      (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) &&
      nodo.moduleSpecifier &&
      ts.isStringLiteral(nodo.moduleSpecifier)
    ) {
      const soloTipos = ts.isImportDeclaration(nodo)
        ? Boolean(
            nodo.importClause?.isTypeOnly ||
              (nodo.importClause?.namedBindings &&
                ts.isNamedImports(nodo.importClause.namedBindings) &&
                !nodo.importClause.name &&
                nodo.importClause.namedBindings.elements.length > 0 &&
                nodo.importClause.namedBindings.elements.every((e) => e.isTypeOnly)),
          )
        : nodo.isTypeOnly;
      const especificador = nodo.moduleSpecifier.text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos });
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuenteDe(archivo));
  return lista;
}

type Funcion = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

const esFuncion = (nodo: ts.Node | undefined): nodo is Funcion =>
  nodo !== undefined && (ts.isFunctionDeclaration(nodo) || ts.isFunctionExpression(nodo) || ts.isArrowFunction(nodo));

/**
 * Lo que un módulo exporta en ejecución, con su función si se puede leer: `export
 * function`, `export const x = async () => …`, `export { x }` y `export default`.
 * Una exportación cuya función no está a la vista (reexportada, desestructurada o
 * envuelta en otra llamada) sale con null, para que quien revisa la rechace.
 */
function exportaciones(fuente: ts.SourceFile): { nombre: string; funcion: Funcion | null }[] {
  const locales = new Map<string, Funcion>();
  for (const s of fuente.statements) {
    if (ts.isFunctionDeclaration(s) && s.name && s.body) locales.set(s.name.text, s);
    if (!ts.isVariableStatement(s)) continue;
    for (const d of s.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && esFuncion(d.initializer)) locales.set(d.name.text, d.initializer);
    }
  }
  const nombres = (n: ts.BindingName): string[] =>
    ts.isIdentifier(n) ? [n.text] : n.elements.flatMap((e) => (ts.isBindingElement(e) ? nombres(e.name) : []));
  const local = (nombre: string) => ({ nombre, funcion: locales.get(nombre) ?? null });

  return fuente.statements.flatMap((s) => {
    if (ts.isExportAssignment(s)) {
      if (ts.isIdentifier(s.expression)) return [{ ...local(s.expression.text), nombre: "default" }];
      return [{ nombre: "default", funcion: esFuncion(s.expression) ? s.expression : null }];
    }
    if (ts.isExportDeclaration(s)) {
      if (s.isTypeOnly) return [];
      if (!s.exportClause || !ts.isNamedExports(s.exportClause)) return [{ nombre: "*", funcion: null }];
      return s.exportClause.elements
        .filter((e) => !e.isTypeOnly)
        .map((e) => ({
          nombre: e.name.text,
          funcion: s.moduleSpecifier ? null : (locales.get((e.propertyName ?? e.name).text) ?? null),
        }));
    }
    const exportado = ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exportado) return [];
    // Sin cuerpo es una firma de sobrecarga: la implementación sale aparte.
    if (ts.isFunctionDeclaration(s)) return s.body ? [{ nombre: s.name?.text ?? "default", funcion: s }] : [];
    if (ts.isVariableStatement(s)) return s.declarationList.declarations.flatMap((d) => nombres(d.name)).map(local);
    return [];
  });
}

const esRequireUser = (nodo: ts.Node): boolean =>
  ts.isAwaitExpression(nodo) &&
  ts.isCallExpression(nodo.expression) &&
  ts.isIdentifier(nodo.expression.expression) &&
  nodo.expression.expression.text === "requireUser";

/**
 * True si la función espera `requireUser()` en su propio cuerpo. No cuenta un
 * comentario, una llamada sin `await` (no detiene nada) ni la de una función
 * interna, que puede no ejecutarse.
 */
function validaSesion(funcion: Funcion | null): boolean {
  const visitar = (nodo: ts.Node): boolean => {
    if (ts.isFunctionLike(nodo)) return false;
    if (esRequireUser(nodo)) return true;
    return ts.forEachChild(nodo, visitar) ?? false;
  };
  return funcion?.body ? visitar(funcion.body) : false;
}

const exportadasSinSesion = (fuente: ts.SourceFile): string[] =>
  exportaciones(fuente).filter((e) => !validaSesion(e.funcion)).map((e) => e.nombre);

/** Módulos que leen datos o hablan con terceros: usarlos exige haber validado la sesión. */
const LEE_DATOS = /^src\/(features\/[^/]+\/(data|server)\/|db($|\/(?!schema)))/;

/**
 * Funciones de una página o layout que usan algo de `data/`, `server/` o `db/`
 * sin haber esperado antes `requireUser()`. En una página la sesión se valida en
 * el componente que va dentro de `<Suspense>`, no en la función exportada, así
 * que se mira cada función de primer nivel. Un layout no protege a sus páginas:
 * Next.js los pinta por separado.
 */
function lecturasSinSesion(archivo: string, fuente: ts.SourceFile): string[] {
  const deDatos = new Set<string>();
  for (const s of fuente.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !s.importClause) continue;
    if (s.importClause.isTypeOnly || !LEE_DATOS.test(resolver(archivo, s.moduleSpecifier.text) ?? "")) continue;
    if (s.importClause.name) deDatos.add(s.importClause.name.text);
    const enlaces = s.importClause.namedBindings;
    if (enlaces && ts.isNamespaceImport(enlaces)) deDatos.add(enlaces.name.text);
    if (enlaces && ts.isNamedImports(enlaces)) {
      for (const e of enlaces.elements) if (!e.isTypeOnly) deDatos.add(e.name.text);
    }
  }

  return fuente.statements.flatMap((s) => {
    if (ts.isImportDeclaration(s)) return [];
    let sesion = Infinity;
    let lectura = Infinity;
    const visitar = (nodo: ts.Node, interna: boolean): void => {
      if (esRequireUser(nodo) && !interna) sesion = Math.min(sesion, nodo.getStart(fuente));
      if (ts.isIdentifier(nodo) && deDatos.has(nodo.text)) lectura = Math.min(lectura, nodo.getStart(fuente));
      ts.forEachChild(nodo, (hijo) => visitar(hijo, interna || (ts.isFunctionLike(nodo) && nodo !== s)));
    };
    visitar(s, false);
    if (lectura === Infinity || sesion < lectura) return [];
    return [ts.isFunctionDeclaration(s) ? (s.name?.text ?? "default") : s.getText(fuente).slice(0, 40)];
  });
}

/** True si el archivo tiene la directiva "use server", al inicio o dentro de una función. */
function usaDirectivaServidor(fuente: ts.SourceFile): boolean {
  const visitar = (nodo: ts.Node): boolean =>
    (ts.isExpressionStatement(nodo) && ts.isStringLiteral(nodo.expression) && nodo.expression.text === "use server") ||
    (ts.forEachChild(nodo, visitar) ?? false);
  return visitar(fuente);
}

/**
 * Globales que abren una conexión sin importar nada: se saltarían la lista de
 * PERMITIDOS_EN_DATA. Se buscan como identificadores o acceso por corchetes al
 * objeto global, no como texto, para no confundirlos con comentarios o `x.fetch`.
 */
const GLOBALES_OBJETO = new Set(["globalThis", "global", "window"]);
const GLOBALES_DE_RED = new Set(["fetch", "WebSocket", "EventSource", "XMLHttpRequest"]);
const MIEMBROS_DE_RED = new Set(["sendBeacon"]);

function globalesDeRed(archivo: string): string[] {
  const usados: string[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isElementAccessExpression(nodo) &&
      ts.isIdentifier(nodo.expression) &&
      GLOBALES_OBJETO.has(nodo.expression.text)
    ) {
      usados.push(`${nodo.expression.text}[...]`);
    } else if (ts.isIdentifier(nodo) && MIEMBROS_DE_RED.has(nodo.text)) {
      usados.push(nodo.text);
    } else if (
      ts.isIdentifier(nodo) &&
      GLOBALES_DE_RED.has(nodo.text) &&
      !(
        ts.isPropertyAccessExpression(nodo.parent) &&
        nodo.parent.name === nodo &&
        !(ts.isIdentifier(nodo.parent.expression) && GLOBALES_OBJETO.has(nodo.parent.expression.text))
      ) &&
      !(ts.isPropertyAssignment(nodo.parent) && nodo.parent.name === nodo)
    ) {
      usados.push(nodo.text);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuenteDe(archivo));
  return usados;
}

/** Tablas que declara el esquema (`export const x = pgTable(…)`). */
function tablasDelEsquema(): Set<string> {
  const tablas = new Set<string>();
  for (const archivo of TODOS.filter((a) => rel(a).startsWith("src/db/schema/"))) {
    for (const s of fuenteDe(archivo).statements) {
      if (!ts.isVariableStatement(s)) continue;
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || !d.initializer) continue;
        if (/^pgTable\b/.test(d.initializer.getText(fuenteDe(archivo)))) tablas.add(d.name.text);
      }
    }
  }
  return tablas;
}

const ESCRIBE = new Set(["insert", "update", "delete"]);
const SQL_QUE_ESCRIBE = /^`\s*(insert\s+into|update\s|delete\s+from|merge\s+into|truncate\s)/i;

/**
 * Tablas que escribe un archivo con `insert`, `update` o `delete` de Drizzle.
 * Una escritura cuya tabla no se puede leer (una variable, SQL a mano) sale con
 * `?`, para que la regla la rechace.
 */
function escrituras(fuente: ts.SourceFile, tablas: ReadonlySet<string>): string[] {
  const nombres = new Map<string, string>();
  for (const s of fuente.statements) {
    const enlaces = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : undefined;
    if (!enlaces || !ts.isNamedImports(enlaces)) continue;
    for (const e of enlaces.elements) nombres.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  const halladas = new Set<string>();
  const visitar = (nodo: ts.Node): void => {
    if (ts.isTaggedTemplateExpression(nodo) && nodo.tag.getText(fuente).startsWith("sql") && SQL_QUE_ESCRIBE.test(nodo.template.getText(fuente))) {
      halladas.add("? SQL a mano");
    }
    if (ts.isCallExpression(nodo) && ts.isPropertyAccessExpression(nodo.expression) && ESCRIBE.has(nodo.expression.name.text)) {
      const [tabla] = nodo.arguments;
      const nombre =
        tabla && ts.isIdentifier(tabla) ? nombres.get(tabla.text) : tabla && ts.isPropertyAccessExpression(tabla) ? tabla.name.text : undefined;
      // `Map.delete(x)` y `hash.update(x)` no son escrituras: cuentan las que llevan una tabla o salen de la conexión.
      if (nombre && tablas.has(nombre)) halladas.add(nombre);
      else if (/^(db|tx)$/.test(nodo.expression.expression.getText(fuente))) halladas.add(`? ${tabla?.getText(fuente) ?? ""}`);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return [...halladas];
}

function encontrarCiclo(grafo: Record<string, readonly string[]>): string[] | null {
  const visitados = new Set<string>();
  const activos = new Set<string>();
  const camino: string[] = [];

  function visitar(nodo: string): string[] | null {
    if (activos.has(nodo)) return [...camino.slice(camino.indexOf(nodo)), nodo];
    if (visitados.has(nodo)) return null;
    visitados.add(nodo);
    activos.add(nodo);
    camino.push(nodo);
    for (const dep of grafo[nodo] ?? []) {
      const ciclo = visitar(dep);
      if (ciclo) return ciclo;
    }
    camino.pop();
    activos.delete(nodo);
    return null;
  }

  for (const nodo of Object.keys(grafo)) {
    const ciclo = visitar(nodo);
    if (ciclo) return ciclo;
  }
  return null;
}

const featureDe = (ruta: string) => ruta.match(/^src\/features\/([^/]+)\//)?.[1] ?? null;

const ROLES_NO_RAIZ = new Set(["data", "server", "components", "hooks"]);

/** Módulos que `data/` puede alcanzar en el repo y que el recorrido vigila transitivamente. */
function esModuloSeguidoPorData(abs: string): boolean {
  const r = rel(abs);
  if (/\.test\.tsx?$/.test(r)) return false;
  if (r === "src/db/index.ts" || r === "src/env.ts") return true;
  if (r.startsWith("src/db/schema/")) return true;
  // Consultas compartidas entre features (`src/db/expediente.ts`): se siguen para que solo usen Drizzle.
  if (r.startsWith("src/db/")) return true;
  // Utilidades de lib/ (formato, URL…): se siguen para vigilar también lo que importan.
  if (r.startsWith("src/lib/")) return true;
  const segs = r.split("/");
  return segs[0] === "src" && segs[1] === "features" && (segs.length === 4 || !ROLES_NO_RAIZ.has(segs[3] ?? ""));
}

const TODOS = archivos(SRC);
const DE_FEATURES = TODOS.filter((a) => rel(a).startsWith("src/features/"));
/** Lo que se despliega de `data/`: sus tests importan Vitest y fixtures, y no salen del repo. */
const DE_DATA = DE_FEATURES.filter((a) => /\/data\//.test(rel(a)) && !/\.test\.tsx?$/.test(a));

function modulosAlcanzadosDesdeData(): Map<string, string | null> {
  const pendientes = [...DE_DATA];
  const alcanzados = new Map<string, string | null>(pendientes.map((a) => [a, null]));

  while (pendientes.length > 0) {
    const archivo = pendientes.pop()!;
    for (const imp of imports(archivo)) {
      if (imp.soloTipos) continue;
      const resuelto = resolverArchivo(archivo, imp.especificador);
      if (!resuelto || alcanzados.has(resuelto) || !esModuloSeguidoPorData(resuelto)) continue;
      alcanzados.set(resuelto, archivo);
      pendientes.push(resuelto);
    }
  }
  return alcanzados;
}

const coincidePrefijo = (valor: string, prefijo: string) => valor === prefijo || valor.startsWith(`${prefijo}/`);

/* -------------------------------------------------------------------------- */

// Analizar todo `src/` tarda más que el tope normal cuando la máquina está ocupada.
describe("arquitectura", { timeout: 20_000 }, () => {
  it("toda feature está declarada en DEPENDENCIAS", () => {
    const features = readdirSync(path.join(SRC, "features")).filter((n) =>
      statSync(path.join(SRC, "features", n)).isDirectory(),
    );
    expect(features.filter((f) => !(f in DEPENDENCIAS))).toEqual([]);
  });

  it("no hay ciclos en DEPENDENCIAS", () => {
    expect(encontrarCiclo(DEPENDENCIAS)).toBeNull();
  });

  it("no hay ciclos de ejecución entre archivos de src", () => {
    const grafo: Record<string, string[]> = {};
    for (const archivo of TODOS) {
      if (/\.test\.tsx?$/.test(archivo)) continue;
      grafo[rel(archivo)] = imports(archivo).flatMap((imp) => {
        if (imp.soloTipos) return [];
        const destino = resolverArchivo(archivo, imp.especificador);
        return destino ? [rel(destino)] : [];
      });
    }
    expect(encontrarCiclo(grafo)).toBeNull();
  });

  it("domain/ solo ejecuta reglas del dominio y utilidades puras", () => {
    const violaciones = DE_FEATURES.filter((a) => rel(a).includes("/domain/") && !/\.test\.tsx?$/.test(a))
      .flatMap((archivo) =>
        imports(archivo)
          .filter(
            (i) =>
              !i.soloTipos &&
              !PERMITIDOS_EN_DOMAIN.includes(i.especificador) &&
              !(i.destino && DESTINOS_PUROS.some((r) => r.test(i.destino!))),
          )
          .map((i) => `${rel(archivo)} → ${i.especificador}`),
      );
    expect(violaciones).toEqual([]);
  });

  it("toda dependencia declarada se usa", () => {
    // Un permiso que nadie usa deja entrar un acoplamiento sin que nadie lo decida.
    const usadas = new Set(
      DE_FEATURES.flatMap((archivo) =>
        imports(archivo).map((i) => `${featureDe(rel(archivo))} → ${featureDe(`${i.destino ?? ""}/`)}`),
      ),
    );
    const sobrantes = Object.entries(DEPENDENCIAS)
      .flatMap(([feature, otras]) => otras.map((otra) => `${feature} → ${otra}`))
      .filter((arista) => !usadas.has(arista));
    expect(sobrantes).toEqual([]);
  });

  it("las features solo dependen de las declaradas", () => {
    const violaciones = DE_FEATURES.flatMap((archivo) => {
      const propia = featureDe(rel(archivo))!;
      return imports(archivo)
        .map((i) => featureDe(`${i.destino ?? ""}/`))
        .filter((otra): otra is string => otra !== null && otra !== propia && !DEPENDENCIAS[propia]?.includes(otra))
        .map((otra) => `${rel(archivo)} → features/${otra}`);
    });
    expect(violaciones).toEqual([]);
  });

  it("src/components/ y src/hooks/ no dependen de ninguna feature", () => {
    // UI genérica: si necesita algo de una feature (aunque sea un tipo), es UI de esa feature.
    const violaciones = TODOS.filter((a) => /^src\/(components|hooks)\//.test(rel(a))).flatMap((archivo) =>
      imports(archivo)
        .filter((i) => featureDe(`${i.destino ?? ""}/`) !== null)
        .map((i) => `${rel(archivo)} → ${i.especificador}`),
    );
    expect(violaciones).toEqual([]);
  });

  it("src/components/ y src/hooks/ no dependen del esquema ni de la base de datos", () => {
    // UI sin dominio: si necesita un tipo del esquema, lo declara ella misma o vive en una feature.
    const violaciones = TODOS.filter((a) => /^src\/(components|hooks)\//.test(rel(a))).flatMap((archivo) =>
      imports(archivo)
        .filter((i) => i.destino?.startsWith("src/db/") || i.destino === "src/db")
        .map((i) => `${rel(archivo)} → ${i.especificador}`),
    );
    expect(violaciones).toEqual([]);
  });

  it("src/components/ no tiene archivos sueltos en la raíz", () => {
    const sueltos = readdirSync(path.join(SRC, "components")).filter((nombre) =>
      statSync(path.join(SRC, "components", nombre)).isFile(),
    );
    expect(sueltos).toEqual([]);
  });

  it("src/lib/ no depende de ninguna feature", () => {
    // Código transversal: lo usan todas las features, así que no puede depender de una.
    const violaciones = TODOS.filter((a) => rel(a).startsWith("src/lib/")).flatMap((archivo) =>
      imports(archivo)
        .filter((i) => featureDe(`${i.destino ?? ""}/`) !== null)
        .map((i) => `${rel(archivo)} → ${i.especificador}`),
    );
    expect(violaciones).toEqual([]);
  });

  it("src/app/ solo contiene rutas y convenciones de Next.js", () => {
    const fuera = TODOS.filter((a) => rel(a).startsWith("src/app/"))
      .filter((a) => !ARCHIVOS_DE_RUTA.has(path.basename(a)))
      .map(rel);
    expect(fuera).toEqual([]);
  });

  it("data/, server/ y los módulos de servidor en lib/ empiezan con import \"server-only\"", () => {
    const servidor = [
      ...DE_FEATURES.filter((a) => /\/(data|server)\//.test(rel(a)) && !/\.test\.tsx?$/.test(a)),
      ...["ai", "documentos"].flatMap((d) =>
        archivos(path.join(SRC, "lib", d)).filter((a) => !/\.test\.tsx?$/.test(a)),
      ),
      ...SERVIDOR_EN_LIB.map((r) => path.join(RAIZ, r)),
    ];
    const sinMarca = servidor.filter((a) => imports(a)[0]?.especificador !== "server-only").map(rel);
    expect(sinMarca).toEqual([]);
  });

  it("data/ solo habla con nuestra base de datos", () => {
    const alcanzados = modulosAlcanzadosDesdeData();
    const violaciones: string[] = [];

    for (const archivo of alcanzados.keys()) {
      const r = rel(archivo);
      const carpeta = path.posix.dirname(r);
      const esDb = r === "src/db/index.ts";

      for (const imp of imports(archivo)) {
        if (imp.soloTipos) continue;
        const resuelto = resolverArchivo(archivo, imp.especificador);
        if (resuelto) {
          if (alcanzados.has(resuelto) || path.posix.dirname(rel(resuelto)) === carpeta) continue;
          violaciones.push(`${r} → ${imp.especificador}`);
          continue;
        }
        if (imp.destino) {
          if (
            PERMITIDOS_EN_DATA.some((p) => coincidePrefijo(imp.destino!, p)) ||
            path.posix.dirname(imp.destino) === carpeta
          ) {
            continue;
          }
          violaciones.push(`${r} → ${imp.especificador}`);
          continue;
        }
        if (isBuiltin(imp.especificador)) {
          if (BUILTINS_CON_RED.has(imp.especificador.replace(/^node:/, ""))) {
            violaciones.push(`${r} → ${imp.especificador}`);
          }
          continue;
        }
        const permitidos = esDb ? [...PERMITIDOS_EN_DATA, ...SOLO_EN_DB] : PERMITIDOS_EN_DATA;
        if (!permitidos.some((p) => coincidePrefijo(imp.especificador, p))) {
          violaciones.push(`${r} → ${imp.especificador}`);
        }
      }
    }

    expect(violaciones).toEqual([]);
  });

  it("cada tabla tiene una feature dueña", () => {
    const declaradas = Object.values(TABLAS).flat();
    expect([...declaradas].sort()).toEqual([...tablasDelEsquema()].sort());
  });

  it("cada tabla la escribe solo su feature", () => {
    const tablas = tablasDelEsquema();
    const ajenas: Record<string, string[]> = {};
    for (const archivo of TODOS.filter((a) => !/\.test\.tsx?$/.test(a))) {
      const r = rel(archivo);
      const propias = TABLAS[featureDe(r) ?? (r.startsWith("src/db/") ? "db" : "")] ?? [];
      const otras = escrituras(fuenteDe(archivo), tablas).filter((t) => !propias.includes(t));
      if (otras.length > 0) ajenas[r] = otras.sort();
    }
    // Igualdad exacta: una excepción que ya no hace falta también falla, para que se quite.
    expect(ajenas).toEqual(ESCRITURAS_AJENAS);
  });

  it("data/ no usa globales de red", () => {
    const alcanzados = modulosAlcanzadosDesdeData();
    const violaciones = [...alcanzados.keys()].flatMap((archivo) =>
      globalesDeRed(archivo).map((g) => `${rel(archivo)} → ${g}`),
    );
    expect(violaciones).toEqual([]);
  });

  it("quien importa data/ desde una ruta o una acción valida la sesión", () => {
    // Inngest y los módulos de features corren detrás de un punto de entrada
    // que ya validó; las páginas, rutas y Server Actions son ese punto.
    const entradas = TODOS.filter((a) => rel(a).startsWith("src/app/") || /\/actions\.ts$/.test(a));
    const sinSesion = entradas
      .filter((a) => imports(a).some((i) => !i.soloTipos && /^src\/features\/[^/]+\/data\//.test(i.destino ?? "")))
      .filter((a) => !readFileSync(a, "utf8").includes("requireUser("))
      .map(rel);
    expect(sinSesion).toEqual([]);
  });

  it("cada página y layout valida la sesión antes de leer datos", () => {
    const paginas = TODOS.filter((a) => /^src\/app\/(.+\/)?(page|layout)\.tsx$/.test(rel(a)));
    const privadas = paginas.filter((a) => !PAGINAS_SIN_SESION.has(rel(a)));
    const contieneSesion = (nodo: ts.Node): boolean => esRequireUser(nodo) || (ts.forEachChild(nodo, contieneSesion) ?? false);
    expect(privadas.filter((a) => !contieneSesion(fuenteDe(a))).map(rel)).toEqual([]);
    // En todas, también en las públicas: si una de esas lee datos, deja de serlo.
    const sinSesion = paginas.flatMap((a) => lecturasSinSesion(a, fuenteDe(a)).map((f) => `${rel(a)}: ${f}`));
    expect(sinSesion).toEqual([]);
    expect([...PAGINAS_SIN_SESION].filter((r) => !paginas.map(rel).includes(r))).toEqual([]);
  });

  it("alguien envía cada evento de Inngest", () => {
    // Un evento que nadie envía deja una función muerta que se sigue manteniendo.
    const eventos = exportaciones(fuenteDe(path.join(SRC, "inngest", "events.ts"))).map((e) => e.nombre);
    const enviados = new Set<string>();
    const visitar = (nodo: ts.Node): void => {
      if (
        ts.isCallExpression(nodo) &&
        ts.isPropertyAccessExpression(nodo.expression) &&
        nodo.expression.name.text === "create" &&
        ts.isIdentifier(nodo.expression.expression)
      ) {
        enviados.add(nodo.expression.expression.text);
      }
      ts.forEachChild(nodo, visitar);
    };
    for (const archivo of TODOS) if (!/\.test\.tsx?$/.test(archivo)) visitar(fuenteDe(archivo));
    expect(eventos.length).toBeGreaterThan(0);
    expect(eventos.filter((e) => !enviados.has(e))).toEqual([]);
  });

  it("cada Server Action exportada llama a requireUser()", () => {
    const acciones = DE_FEATURES.filter((a) => a.endsWith("/actions.ts"));
    const sinSesion = acciones.flatMap((archivo) =>
      exportadasSinSesion(fuenteDe(archivo))
        .filter((nombre) => !ACCIONES_PUBLICAS[rel(archivo)]?.has(nombre))
        .map((nombre) => `${rel(archivo)}: ${nombre}`),
    );
    expect(acciones.length).toBeGreaterThan(0);
    expect(sinSesion).toEqual([]);
  });

  it("las Server Actions solo se declaran en el actions.ts de una feature", () => {
    // En otro archivo quedarían fuera de la regla anterior.
    const fuera = TODOS.filter((a) => !/^src\/features\/[^/]+\/actions\.ts$/.test(rel(a)))
      .filter((a) => usaDirectivaServidor(fuenteDe(a)))
      .map(rel);
    expect(fuera).toEqual([]);
  });

  it("cada método de un route handler llama a requireUser()", () => {
    const rutas = TODOS.filter((a) => /^src\/app\/(.+\/)?route\.ts$/.test(rel(a)));
    const sinSesion = rutas
      .filter((a) => !RUTAS_SIN_SESION.has(rel(a)))
      .flatMap((archivo) =>
        exportadasSinSesion(fuenteDe(archivo))
          .filter((nombre) => METODOS_HTTP.has(nombre) || nombre === "*")
          .map((nombre) => `${rel(archivo)}: ${nombre}`),
      );
    expect(sinSesion).toEqual([]);
    expect([...RUTAS_SIN_SESION].filter((r) => !rutas.map(rel).includes(r))).toEqual([]);
  });

  it("no hay archivos barril en features", () => {
    expect(DE_FEATURES.filter((a) => /\/index\.tsx?$/.test(a)).map(rel)).toEqual([]);
  });
});

describe("detección de exportaciones sin sesión", () => {
  const revisar = (codigo: string) =>
    exportadasSinSesion(ts.createSourceFile("prueba.ts", codigo, ts.ScriptTarget.Latest, true));

  it.each([
    ["función", "export async function a() { await requireUser(); }"],
    ["flecha", "export const a = async () => { const u = await requireUser(); return u; };"],
    ["flecha sin llaves", "export const a = async () => (await requireUser()).id;"],
    ["exportada aparte", "async function a() { await requireUser(); }\nexport { a as b };"],
    ["por defecto", "export default async function () { await requireUser(); }"],
    ["solo tipos", "type T = string;\nexport type { T };\nexport type U = T;"],
  ])("acepta: %s", (_caso, codigo) => {
    expect(revisar(codigo)).toEqual([]);
  });

  it.each([
    ["flecha sin sesión", "export const a = async () => 1;", ["a"]],
    ["un método sí y otro no", "export async function GET() { await requireUser(); }\nexport async function POST() {}", ["POST"]],
    ["solo en un comentario", "export async function a() { /* await requireUser() */ }", ["a"]],
    ["sin await", "export async function a() { requireUser(); }", ["a"]],
    ["en una función interna", "export async function a() { const f = async () => { await requireUser(); }; }", ["a"]],
    ["exportada aparte", "const a = async () => 1;\nexport { a as b };", ["b"]],
    ["reexportada", 'export { a } from "./otro";\nexport * from "./mas";', ["a", "*"]],
    ["envuelta", "export const a = envolver(async () => { await requireUser(); });", ["a"]],
    ["desestructurada", "export const { GET, POST } = servir();", ["GET", "POST"]],
  ])("rechaza: %s", (_caso, codigo, esperado) => {
    expect(revisar(codigo)).toEqual(esperado);
  });
});

describe("detección de páginas que leen sin sesión", () => {
  const pagina = path.join(SRC, "app", "prueba", "page.tsx");
  const revisar = (cuerpo: string) =>
    lecturasSinSesion(
      pagina,
      ts.createSourceFile(pagina, `import { leer } from "@/features/x/server/leer";\n${cuerpo}`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX),
    );

  it.each([
    ["sesión y luego lectura", "async function C() { await requireUser(); return leer(); }"],
    ["sin lecturas", "export default function P() { return <C />; }"],
  ])("acepta: %s", (_caso, codigo) => {
    expect(revisar(codigo)).toEqual([]);
  });

  it.each([
    ["sin sesión", "async function C() { return leer(); }", ["C"]],
    ["sesión después de leer", "async function C() { const d = await leer(); await requireUser(); return d; }", ["C"]],
    ["solo en un comentario", "async function C() { /* await requireUser() */ return leer(); }", ["C"]],
    ["sin await", "async function C() { requireUser(); return leer(); }", ["C"]],
    ["en una función interna", "async function C() { const f = async () => { await requireUser(); }; return leer(); }", ["C"]],
    ["la valida otro componente", "async function A() { await requireUser(); }\nasync function B() { return leer(); }", ["B"]],
  ])("rechaza: %s", (_caso, codigo, esperado) => {
    expect(revisar(codigo)).toEqual(esperado);
  });
});

describe("detección de escrituras", () => {
  const revisar = (cuerpo: string) =>
    escrituras(
      ts.createSourceFile("prueba.ts", `import { hilos, proyectos as p } from "@/db/schema";\n${cuerpo}`, ts.ScriptTarget.Latest, true),
      new Set(["hilos", "proyectos"]),
    );

  it.each([
    ["insert", "await db.insert(hilos).values(v);", ["hilos"]],
    ["en una transacción", "await tx.update(hilos).set(v);", ["hilos"]],
    ["después de with", "await db.with(c).delete(hilos);", ["hilos"]],
    ["con alias", "await db.update(p).set(v);", ["proyectos"]],
    ["por espacio de nombres", "await db.update(schema.proyectos).set(v);", ["proyectos"]],
    ["tabla en una variable", "await db.insert(tabla).values(v);", ["? tabla"]],
    ["SQL a mano", "await db.execute(sql`delete from hilos`);", ["? SQL a mano"]],
    ["una lectura", "await db.select().from(hilos).for('update');", []],
    ["un Map y un hash", "mapa.delete(clave); createHash('sha256').update(texto);", []],
  ])("%s", (_caso, codigo, esperado) => {
    expect(revisar(codigo)).toEqual(esperado);
  });
});
