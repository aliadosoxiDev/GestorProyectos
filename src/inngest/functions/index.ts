import { actualizarMemoriaFn } from "./actualizar-memoria";
import { armarPresupuestoFn } from "./armar-presupuesto";
import { evaluarCompletitudFn } from "./evaluar-completitud";
import { extraerTextoFn } from "./extraer-texto";
import { extraerTextoBibliotecaFn } from "./extraer-texto-biblioteca";
import { formularDocumentoFn } from "./formular-documento";
import { conversarFaseFn } from "./conversar-fase";
import { conversarIdeaFn } from "./conversar-idea";
import { idearProyectoFn } from "./idear-proyecto";
import { llenarFormatosFn } from "./llenar-formatos";
import { recompilarDocumentoFn } from "./recompilar-documento";

export const functions = [actualizarMemoriaFn, evaluarCompletitudFn, extraerTextoFn, extraerTextoBibliotecaFn, idearProyectoFn, conversarIdeaFn, conversarFaseFn, llenarFormatosFn, formularDocumentoFn, armarPresupuestoFn, recompilarDocumentoFn];
