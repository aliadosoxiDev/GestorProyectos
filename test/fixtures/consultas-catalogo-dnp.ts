/**
 * Búsquedas en el catálogo de productos del DNP con los códigos que valen como
 * respuesta. Se escogieron leyendo el catálogo, antes de correr la búsqueda.
 */
export type ConsultaCatalogo = { consulta: string; codigos: string[] };

/** Lo que Hugo escribió en `buscarCatalogoDnp` en diciembre de 2026, según las trazas de producción. */
export const catalogoDeHugo: ConsultaCatalogo[] = [
  { consulta: "fortalecimiento capacidades docentes educacion inicial preescolar basica media", codigos: ["2201074"] },
  { consulta: "fortalecimiento capacidades docentes", codigos: ["2201074"] },
  { consulta: "infraestructura educativa dotada", codigos: ["2201069"] },
  { consulta: "infraestructura educativa dotada dispositivos tecnologicos", codigos: ["2201069", "2201070"] },
  { consulta: "mobiliario escolar menaje", codigos: ["2201069", "2201070"] },
];

/** Lo que se compra o se construye, dicho como lo diría una persona. */
export const catalogoDePersona: ConsultaCatalogo[] = [
  { consulta: "motoniveladora y retroexcavadora para el municipio", codigos: ["2402125"] },
  { consulta: "arreglar la carretera de la vereda", codigos: ["2402041", "2402045", "2402112", "2402042", "2402096"] },
  { consulta: "pavimentar un camino rural en concreto", codigos: ["2402042", "2402041"] },
  { consulta: "pupitres para los colegios", codigos: ["2201069", "2201070"] },
  { consulta: "computadores para las escuelas", codigos: ["2201069", "2201070", "2301062"] },
  { consulta: "almuerzos para los estudiantes", codigos: ["2201028", "2201079"] },
  { consulta: "buses para llevar los niños al colegio", codigos: ["2201029"] },
  { consulta: "salones nuevos para la escuela", codigos: ["2201051", "2201052"] },
  { consulta: "paneles solares para veredas sin luz", codigos: ["2102058", "2102038", "2102062"] },
  { consulta: "lámparas y postes para las calles", codigos: ["2102011", "2102012", "2102013", "2102069"] },
  { consulta: "llevar agua a las casas de la vereda", codigos: ["4003015", "4003016", "4003017", "4003053", "4003066", "4003063"] },
  { consulta: "tratamiento de aguas negras", codigos: ["4003018", "4003019", "4003020", "4003032", "4003040", "4003014"] },
  { consulta: "baños para casas campesinas", codigos: ["4003044"] },
  { consulta: "manejo de basuras", codigos: ["4003010", "4003012", "4003021", "4003022", "4003023", "4003030", "4003031", "4003033"] },
  { consulta: "muro para contener el derrumbe de la montaña", codigos: ["3205010", "3205018", "3205021", "4503022", "2402098"] },
  { consulta: "protección contra crecientes del río", codigos: ["3205027", "3205020", "3205028", "3205021", "4503022"] },
  { consulta: "refugio para damnificados", codigos: ["4503005", "4503006", "4503010", "4503011"] },
  { consulta: "mercados y cobijas para familias afectadas por el sismo", codigos: ["4503028", "4503004"] },
  { consulta: "edificio para los bomberos", codigos: ["4503014", "4503015"] },
  { consulta: "hogar para ancianos", codigos: ["4104001", "4104002", "4104006", "4104007", "4104008", "4104013", "4104014", "4104015"] },
  { consulta: "jardín infantil", codigos: ["4102001", "4102004", "4102005", "4102006", "4102007"] },
  { consulta: "aparatos de ejercicio en el parque", codigos: ["4301024"] },
  { consulta: "cancha de fútbol para el barrio", codigos: ["4301014", "4301015", "4301025", "4301026", "4301027", "4301029"] },
  { consulta: "cámaras de vigilancia", codigos: ["4501028"] },
  { consulta: "camas y equipos para el hospital", codigos: ["1906005", "1906012", "1906019", "1906026"] },
  { consulta: "puesto de salud nuevo", codigos: ["1906030", "1906047"] },
  { consulta: "sembrar árboles en la cuenca", codigos: ["3202005", "3202006"] },
  { consulta: "wifi gratis en el parque", codigos: ["2301079"] },
  { consulta: "sitio para que los campesinos vendan la cosecha", codigos: ["1709078", "1709081", "1709121", "1709123", "1709127", "1709016", "3502081"] },
  { consulta: "paso elevado para peatones", codigos: ["2401039", "2409041", "2402122", "2402130", "2402051"] },
];
