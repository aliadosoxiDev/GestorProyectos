/**
 * Esquema de la base de datos, un archivo por entidad.
 *
 * Todas las tablas tienen RLS activado y SIN políticas: nadie puede leerlas
 * con la llave pública de Supabase. El acceso a datos pasa siempre por el
 * servidor (Drizzle), que valida la sesión antes de consultar.
 *
 * Este índice es el único barril permitido: drizzle-kit y el cliente `db`
 * necesitan el esquema completo en un solo objeto.
 */
export * from "./enums";
export * from "./proyectos";
export * from "./alcances";
export * from "./documentos";
export * from "./drive";
export * from "./textos-documento";
export * from "./fragmentos-documento";
export * from "./requisitos";
export * from "./evaluaciones";
export * from "./ideaciones";
export * from "./hilos";
export * from "./mensajes-fase";
export * from "./adjuntos-chat";
export * from "./mensajes-hilo";
export * from "./formulaciones";
export * from "./formatos";
export * from "./certificados";
export * from "./presupuestos";
export * from "./modelos-mga";
export * from "./radicacion";
export * from "./catalogo-dnp";
export * from "./parametros-evaluacion";
export * from "./conversaciones";
export * from "./biblioteca";
export * from "./criterios";
export * from "./accesos";
export * from "./novedades-vistas";
export * from "./relaciones";
export * from "./memoria-proyecto";
export * from "./avances-ideacion";
