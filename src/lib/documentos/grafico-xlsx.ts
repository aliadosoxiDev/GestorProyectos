import "server-only";
import { attr, booleanoXml, buscarPrimero, buscarTodos, esElemento, hijo, hijos, limpiarHex, textoPlano, type ElementoXml, type TemaDocx } from "./ooxml";
import { escaparHtml } from "./vista-docx";

/**
 * Dibuja en SVG las gráficas de un Excel para el visor: barras, columnas,
 * líneas, áreas, tortas y anillos, solas o combinadas. No busca ser idéntico a
 * Excel: muestra los mismos datos, colores, título y leyenda. De los demás tipos
 * (dispersión, radar) sale un recuadro que lo dice, en vez de un hueco.
 */

export type OpcionesRango = { comoTexto?: boolean; soloVisibles?: boolean; parcial?: boolean };
/** Los valores de un rango como `Datos!$A$2:$A$9`, o `null` si no se pudo leer completo (salvo con `parcial: true`). */
export type LeerRango = (referencia: string, opciones?: OpcionesRango) => (string | number | null)[] | null;

type Serie = { nombre: string; categorias: string[]; valores: (number | null)[]; porcentaje: boolean; color: string; puntos: Map<number, string>; etiquetas: Etiquetas };
type Etiquetas = { valor: boolean; porcentaje: boolean };
type Grupo = { tipo: "barras" | "lineas" | "area" | "torta"; horizontal: boolean; apilado: boolean; al100: boolean; hueco: number; anillo: number; secundario: boolean; series: Serie[] };

const TIPOS: Record<string, Grupo["tipo"]> = {
  barChart: "barras", bar3DChart: "barras", lineChart: "lineas", line3DChart: "lineas", areaChart: "area", area3DChart: "area",
  pieChart: "torta", pie3DChart: "torta", ofPieChart: "torta", doughnutChart: "torta",
};
const ACENTOS = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"];
const TINTA = "#404040";
const SUAVE = "#595959";
/** Más puntos no se distinguen en el visor y harían un SVG muy pesado. */
export const MAX_PUNTOS_GRAFICO = 400;
const MAX_PUNTOS = MAX_PUNTOS_GRAFICO;
const MAX_SERIES = 30;

const LETRA = 12;
const anchoTexto = (texto: string, letra = LETRA) => texto.length * letra * 0.5;
const recortar = (texto: string, ancho: number, letra = LETRA) => {
  const caben = Math.max(1, Math.floor(ancho / (letra * 0.5)));
  return texto.length <= caben ? texto : `${texto.slice(0, Math.max(1, caben - 1)).trimEnd()}…`;
};
const n = (valor: number) => Number(valor.toFixed(1));
const cifra = (valor: number, porcentaje = false) =>
  porcentaje
    ? `${(valor * 100).toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`
    : valor.toLocaleString("es-CO", { maximumFractionDigits: Math.abs(valor) >= 1000 ? 0 : 2, useGrouping: true });

function texto(x: number, y: number, contenido: string, { ancla = "middle", letra = LETRA, color = SUAVE, extra = "" } = {}) {
  return `<text x="${n(x)}" y="${n(y)}" text-anchor="${ancla}" font-size="${letra}" fill="${color}"${extra}>${escaparHtml(contenido)}</text>`;
}

/* -------------------------------------------------------------------------- */
/*                                  Lectura                                   */
/* -------------------------------------------------------------------------- */

/** El color de relleno, o el de la línea si la marca es una línea. */
function colorDe(spPr: ElementoXml | undefined, tema: TemaDocx, deLinea: boolean): string | undefined {
  const relleno = (el: ElementoXml | undefined) => hijo(hijo(el, "solidFill"), "srgbClr") ?? hijo(hijo(el, "solidFill"), "schemeClr");
  const linea = relleno(hijo(spPr, "ln"));
  const nodo = deLinea ? (linea ?? relleno(spPr)) : (relleno(spPr) ?? linea);
  const valor = attr(nodo, "val");
  const hex = nodo?.local === "schemeClr" ? tema.colores[valor ?? ""] : limpiarHex(valor);
  return hex ? `#${hex}` : undefined;
}

/** Los valores de `cat`, `val` o `tx`: primero las celdas actuales si el rango interno se leyó completo, si no la copia guardada. */
function datosDe(el: ElementoXml | undefined, leerRango: LeerRango, opciones: OpcionesRango): { valores: (string | null)[]; formato: string } {
  const copia = buscarPrimero(el, "numCache") ?? buscarPrimero(el, "strCache") ?? buscarPrimero(el, "numLit") ?? buscarPrimero(el, "strLit");
  // Con categorías de varios niveles se usa el primero, que es el más detallado.
  const niveles = buscarPrimero(el, "multiLvlStrCache");
  const puntos = hijos(copia ?? hijo(niveles, "lvl"), "pt");
  const formato = textoPlano(hijo(copia, "formatCode"));
  const referencia = textoPlano(buscarPrimero(el, "f"));
  if (referencia && !buscarPrimero(el, "multiLvlStrRef")) {
    const celdas = leerRango(referencia, { ...opciones, parcial: false });
    if (celdas !== null && celdas.length <= MAX_PUNTOS) {
      return { valores: celdas.map((c) => (c === null ? null : String(c))), formato };
    }
  }
  if (puntos.length) {
    const total = Math.min(Number(attr(hijo(copia ?? niveles, "ptCount"), "val")) || puntos.length, MAX_PUNTOS);
    const valores = Array<string | null>(total).fill(null);
    for (const p of puntos) {
      const i = Number(attr(p, "idx"));
      if (i < total) valores[i] = textoPlano(hijo(p, "v"));
    }
    return { valores, formato };
  }
  // Sin copia guardada (p. ej. openpyxl): lee lo que alcance del rango (hasta MAX_PUNTOS y omitiendo fórmulas sin valor).
  const celdas = referencia ? (leerRango(referencia, { ...opciones, parcial: true }) ?? []).slice(0, MAX_PUNTOS) : [];
  return { valores: celdas.map((c) => (c === null ? null : String(c))), formato };
}

const encendido = (el: ElementoXml | undefined, nombre: string) => Boolean(booleanoXml(hijo(el, nombre)));

function leerGrupo(el: ElementoXml, tema: TemaDocx, leerRango: LeerRango, desde: number, ejesSecundarios: ReadonlySet<string>, soloVisibles: boolean): Grupo {
  const tipo = TIPOS[el.local];
  const agrupacion = attr(hijo(el, "grouping"), "val") ?? "";
  const delGrupo = hijo(el, "dLbls");
  const series = hijos(el, "ser").slice(0, MAX_SERIES).map((ser, i): Serie => {
    const valores = datosDe(hijo(ser, "val"), leerRango, { comoTexto: false, soloVisibles });
    const numeros = valores.valores.map((v) => (v === null || v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v)));
    const categorias = datosDe(hijo(ser, "cat"), leerRango, { comoTexto: true, soloVisibles }).valores.map((c) => c ?? "");
    const tx = hijo(ser, "tx");
    // El nombre de la serie (una celda de encabezado) no depende de plotVisOnly: si ocultan la fila 1, conserva el título.
    const nombre = datosDe(tx, leerRango, { comoTexto: true, soloVisibles: false }).valores[0] ?? (textoPlano(hijo(tx, "v")) || `Serie ${desde + i + 1}`);
    const puntos = new Map<number, string>();
    for (const p of hijos(ser, "dPt")) {
      const color = colorDe(hijo(p, "spPr"), tema, false);
      if (color) puntos.set(Number(attr(hijo(p, "idx"), "val")), color);
    }
    const etiquetas = hijo(ser, "dLbls") ?? delGrupo;
    return {
      nombre,
      categorias: numeros.map((_, k) => categorias[k] || String(k + 1)),
      valores: numeros,
      porcentaje: valores.formato.includes("%"),
      color: colorDe(hijo(ser, "spPr"), tema, tipo === "lineas") ?? acento(tema, desde + i),
      puntos,
      etiquetas: { valor: encendido(etiquetas, "showVal"), porcentaje: encendido(etiquetas, "showPercent") },
    };
  });
  return {
    tipo,
    horizontal: tipo === "barras" && attr(hijo(el, "barDir"), "val") === "bar",
    apilado: /stacked/i.test(agrupacion),
    al100: agrupacion === "percentStacked",
    hueco: Number(attr(hijo(el, "gapWidth"), "val") ?? 150) / 100,
    anillo: el.local === "doughnutChart" ? (Number(attr(hijo(el, "holeSize"), "val")) || 50) / 100 : 0,
    secundario: hijos(el, "axId").some((a) => ejesSecundarios.has(attr(a, "val") ?? "")),
    series,
  };
}

const acento = (tema: TemaDocx, i: number) => `#${tema.colores[ACENTOS[i % ACENTOS.length]] ?? "4472C4"}`;

/** El texto de un título escrito a mano o tomado de una celda. */
function tituloDe(el: ElementoXml | undefined, leerRango: LeerRango): string {
  const titulo = hijo(el, "title");
  if (!titulo) return "";
  const escrito = buscarTodos(titulo, "t").map(textoPlano).join("").trim();
  return escrito || (datosDe(hijo(titulo, "tx"), leerRango, { comoTexto: true, soloVisibles: false }).valores[0] ?? "");
}

/* -------------------------------------------------------------------------- */
/*                                   Dibujo                                   */
/* -------------------------------------------------------------------------- */

type Marco = { x: number; y: number; ancho: number; alto: number };
type Escala = { min: number; max: number; paso: number };

/** Cortes redondos (1, 2 o 5 por una potencia de diez) que incluyen el cero. */
function escalaDe(valores: number[], eje: ElementoXml | undefined): Escala {
  const limite = (nombre: string) => {
    const valor = attr(hijo(hijo(eje, "scaling"), nombre), "val");
    return valor === undefined || !Number.isFinite(Number(valor)) ? undefined : Number(valor);
  };
  const mayor = limite("max") ?? Math.max(0, ...valores);
  const menor = limite("min") ?? Math.min(0, ...valores);
  const rango = mayor - menor > 0 ? mayor - menor : 1;
  const crudo = rango / 5;
  const potencia = 10 ** Math.floor(Math.log10(crudo));
  const paso = [1, 2, 5, 10].map((m) => m * potencia).find((p) => p >= crudo * 0.999) ?? crudo;
  return {
    min: limite("min") ?? Math.floor(menor / paso) * paso,
    max: limite("max") ?? (Math.ceil(mayor / paso) || 1) * paso,
    paso,
  };
}

const cortes = ({ min, max, paso }: Escala) => Array.from({ length: Math.min(50, Math.floor((max - min) / paso + 1e-6) + 1) }, (_, i) => Number((min + i * paso).toPrecision(12)));

/** Desde y hasta dónde va cada valor: del cero, o encima del anterior si están apilados. */
function tramos(grupo: Grupo, categorias: number) {
  const suben = Array<number>(categorias).fill(0);
  const bajan = Array<number>(categorias).fill(0);
  const totales = Array.from({ length: categorias }, (_, c) => grupo.series.reduce((t, s) => t + Math.abs(s.valores[c] ?? 0), 0) || 1);
  return grupo.series.map((s) =>
    Array.from({ length: categorias }, (_, c): [number, number] | null => {
      const crudo = s.valores[c] ?? null;
      if (crudo === null) return null;
      const valor = grupo.al100 ? crudo / totales[c] : crudo;
      if (!grupo.apilado) return [0, valor];
      const pila = valor >= 0 ? suben : bajan;
      const desde = pila[c];
      pila[c] += valor;
      return [desde, pila[c]];
    }),
  );
}

function dibujarTorta(grupo: Grupo, marco: Marco, tema: TemaDocx): string {
  const serie = grupo.series[0];
  if (!serie) return "";
  const total = serie.valores.reduce<number>((t, v) => t + Math.max(0, v ?? 0), 0);
  if (!total) return "";
  const cx = marco.x + marco.ancho / 2;
  const cy = marco.y + marco.alto / 2;
  const conEtiqueta = serie.etiquetas.valor || serie.etiquetas.porcentaje;
  const radio = Math.max(10, Math.min(marco.ancho, marco.alto) / 2 - (conEtiqueta ? 20 : 4));
  const dentro = radio * grupo.anillo;
  const punto = (angulo: number, r: number) => `${n(cx + r * Math.sin(angulo))} ${n(cy - r * Math.cos(angulo))}`;
  let angulo = 0;
  const partes: string[] = [];
  serie.valores.forEach((v, i) => {
    const valor = Math.max(0, v ?? 0);
    if (!valor) return;
    // Un círculo entero no se puede trazar con un solo arco: se cierra un poco antes.
    const giro = Math.min((valor / total) * 2 * Math.PI, 2 * Math.PI - 0.0001);
    const fin = angulo + giro;
    const largo = giro > Math.PI ? 1 : 0;
    const interior = dentro ? `L${punto(fin, dentro)}A${n(dentro)} ${n(dentro)} 0 ${largo} 0 ${punto(angulo, dentro)}` : `L${n(cx)} ${n(cy)}`;
    partes.push(`<path d="M${punto(angulo, radio)}A${n(radio)} ${n(radio)} 0 ${largo} 1 ${punto(fin, radio)}${interior}Z" fill="${serie.puntos.get(i) ?? acento(tema, i)}" stroke="#fff" stroke-width="1.5"/>`);
    if (conEtiqueta && giro > 0.12) {
      const [x, y] = punto(angulo + giro / 2, radio + 13).split(" ").map(Number);
      const rotulo = [serie.etiquetas.valor && cifra(valor, serie.porcentaje), serie.etiquetas.porcentaje && cifra(valor / total, true)].filter(Boolean).join(", ");
      partes.push(texto(x, y + 4, rotulo, { ancla: x > cx + 5 ? "start" : x < cx - 5 ? "end" : "middle", color: TINTA }));
    }
    angulo = fin;
  });
  return partes.join("");
}

function dibujarEjes(grupos: Grupo[], area: ElementoXml, marco: Marco, leerRango: LeerRango): string {
  const horizontal = grupos.some((g) => g.horizontal);
  const ejes = hijos(area, "valAx");
  const ejeCategorias = hijo(area, "catAx") ?? hijo(area, "dateAx");
  const cuantas = Math.max(...grupos.flatMap((g) => g.series.map((s) => s.valores.length)));
  const nombres = grupos[0].series[0].categorias;
  const alReves = attr(hijo(hijo(ejeCategorias, "scaling"), "orientation"), "val") === "maxMin";

  const conTramos = grupos.map((g) => ({ ...g, tramos: tramos(g, cuantas) }));
  const hay = (secundario: boolean) => conTramos.filter((g) => g.secundario === secundario);
  const escalaPara = (secundario: boolean) => {
    const propios = hay(secundario);
    const eje = ejes.find((e) => propios.length > 0 && attr(hijo(e, "crosses"), "val") === (secundario ? "max" : "autoZero")) ?? ejes[secundario ? 1 : 0];
    return {
      escala: escalaDe(propios.flatMap((g) => g.tramos.flat().flatMap((t) => t ?? [])), eje),
      porcentaje: propios.some((g) => g.al100 || g.series[0]?.porcentaje),
    };
  };
  const principal = escalaPara(false);
  const segundo = hay(true).length ? escalaPara(true) : null;

  const tituloCategorias = tituloDe(ejeCategorias, leerRango);
  const tituloValores = tituloDe(ejes[0], leerRango);
  const [tituloIzquierda, tituloAbajo] = horizontal ? [tituloCategorias, tituloValores] : [tituloValores, tituloCategorias];

  // Espacio para los nombres de cada lado.
  const anchoCifras = (e: typeof principal) => Math.max(...cortes(e.escala).map((v) => anchoTexto(cifra(v, e.porcentaje)))) + 10;
  const masLargo = Math.max(...nombres.slice(0, cuantas).map((c) => anchoTexto(c)), 10);
  const izquierda = (horizontal ? Math.min(masLargo + 10, marco.ancho * 0.4) : anchoCifras(principal)) + (tituloIzquierda ? 18 : 0);
  const derecha = segundo && !horizontal ? anchoCifras(segundo) : 14;
  const paso = (marco.ancho - izquierda - derecha) / cuantas;
  const girar = !horizontal && masLargo > paso - 4;
  const abajo = (girar ? Math.min(masLargo * 0.71 + 14, marco.alto * 0.35) : 20) + (tituloAbajo ? 18 : 0);
  const p: Marco = { x: marco.x + izquierda, y: marco.y + 10, ancho: Math.max(10, marco.ancho - izquierda - derecha), alto: Math.max(10, marco.alto - abajo - 10) };

  const enValor = (v: number, { min, max }: Escala) => {
    const parte = Math.max(0, Math.min(1, (v - min) / (max - min || 1)));
    return horizontal ? p.x + parte * p.ancho : p.y + (1 - parte) * p.alto;
  };
  const banda = (horizontal ? p.alto : p.ancho) / cuantas;
  const centro = (c: number) => {
    // En las barras horizontales Excel pone la primera categoría abajo.
    const i = horizontal !== alReves ? cuantas - 1 - c : c;
    return (horizontal ? p.y : p.x) + banda * (i + 0.5);
  };

  const fondo: string[] = [];
  // Cifras largas al pie de unas barras horizontales: se escriben solo las que caben sin montarse.
  const marcasEje = cortes(principal.escala);
  const cadaCifra = horizontal ? Math.max(1, Math.ceil(anchoCifras(principal) / (p.ancho / Math.max(1, marcasEje.length - 1)))) : 1;
  for (const [i, v] of marcasEje.entries()) {
    const en = n(enValor(v, principal.escala));
    fondo.push(horizontal ? `<path d="M${en} ${n(p.y)}V${n(p.y + p.alto)}" stroke="#e2e2e2"/>` : `<path d="M${n(p.x)} ${en}H${n(p.x + p.ancho)}" stroke="#e2e2e2"/>`);
    if (i % cadaCifra) continue;
    const rotulo = cifra(v, principal.porcentaje);
    fondo.push(horizontal ? texto(en, p.y + p.alto + 15, rotulo) : texto(p.x - 6, en + 4, rotulo, { ancla: "end" }));
  }
  if (segundo && !horizontal) {
    for (const v of cortes(segundo.escala)) fondo.push(texto(p.x + p.ancho + 6, enValor(v, segundo.escala) + 4, cifra(v, segundo.porcentaje), { ancla: "start" }));
  }
  // Con muchas categorías solo se nombran las que caben.
  const cada = Math.max(1, Math.ceil(15 / banda));
  for (let c = 0; c < cuantas; c += cada) {
    const nombre = nombres[c] ?? "";
    if (horizontal) fondo.push(texto(p.x - 6, centro(c) + 4, recortar(nombre, izquierda - 10 - (tituloIzquierda ? 18 : 0)), { ancla: "end" }));
    else if (girar) {
      const [x, y] = [n(centro(c) + 4), n(p.y + p.alto + 12)];
      fondo.push(texto(x, y, recortar(nombre, (abajo - (tituloAbajo ? 18 : 0) - 14) / 0.71), { ancla: "end", extra: ` transform="rotate(-45 ${x} ${y})"` }));
    } else fondo.push(texto(centro(c), p.y + p.alto + 15, nombre));
  }
  if (tituloAbajo) fondo.push(texto(p.x + p.ancho / 2, marco.y + marco.alto - 3, recortar(tituloAbajo, p.ancho)));
  if (tituloIzquierda) {
    const [x, y] = [n(marco.x + 11), n(p.y + p.alto / 2)];
    fondo.push(texto(x, y, recortar(tituloIzquierda, p.alto), { extra: ` transform="rotate(-90 ${x} ${y})"` }));
  }

  const marcas: string[] = [];
  const rotulos: string[] = [];
  const orden = { area: 0, barras: 1, lineas: 2, torta: 3 };
  for (const g of [...conTramos].sort((a, b) => orden[a.tipo] - orden[b.tipo])) {
    const { escala } = g.secundario && segundo ? segundo : principal;
    const juntas = g.apilado ? 1 : g.series.length;
    const grueso = banda / (juntas + g.hueco);
    g.series.forEach((s, i) => {
      const puntos = g.tramos[i];
      const lateral = (c: number) => centro(c) + (g.tipo === "barras" && !g.apilado ? (i - (juntas - 1) / 2) * grueso * (horizontal ? -1 : 1) * (alReves ? -1 : 1) : 0);
      if (g.tipo === "barras") {
        puntos.forEach((t, c) => {
          if (!t) return;
          const [a, b] = [enValor(t[0], escala), enValor(t[1], escala)];
          const [menor, largo, lado] = [Math.min(a, b), Math.abs(a - b), lateral(c) - grueso / 2];
          const caja = horizontal ? [menor, lado, largo, grueso] : [lado, menor, grueso, largo];
          marcas.push(`<rect x="${n(caja[0])}" y="${n(caja[1])}" width="${n(caja[2])}" height="${n(caja[3])}" fill="${s.puntos.get(c) ?? s.color}"/>`);
        });
      } else {
        // Un dato vacío corta la línea.
        const corridas: number[][] = [[]];
        puntos.forEach((t, c) => (t ? corridas.at(-1)!.push(c) : corridas.push([])));
        for (const corrida of corridas) {
          if (!corrida.length) continue;
          const linea = corrida.map((c) => `${n(centro(c))} ${n(enValor(puntos[c]![1], escala))}`);
          if (g.tipo === "lineas") {
            marcas.push(`<path d="M${linea.join("L")}" fill="none" stroke="${s.color}" stroke-width="2.25" stroke-linejoin="round"/>`);
            if (cuantas <= 40) for (const punto of linea) marcas.push(`<circle cx="${punto.split(" ")[0]}" cy="${punto.split(" ")[1]}" r="3" fill="${s.color}"/>`);
          } else {
            const base = [...corrida].reverse().map((c) => `${n(centro(c))} ${n(enValor(puntos[c]![0], escala))}`);
            marcas.push(`<path d="M${[...linea, ...base].join("L")}Z" fill="${s.color}" fill-opacity="0.85"/>`);
          }
        }
      }
      if (!s.etiquetas.valor) return;
      puntos.forEach((t, c) => {
        if (!t) return;
        const rotulo = cifra(s.valores[c]!, s.porcentaje);
        const fin = enValor(t[1], escala);
        const medio = (enValor(t[0], escala) + fin) / 2;
        const dentro = g.apilado && g.tipo === "barras";
        const largo = Math.abs(fin - enValor(t[0], escala));
        if (dentro && largo < (horizontal ? anchoTexto(rotulo) : LETRA + 2)) return;
        const sube = t[1] >= 0;
        if (horizontal) rotulos.push(texto(dentro ? medio : fin + (sube ? 4 : -4), lateral(c) + 4, rotulo, { ancla: dentro ? "middle" : sube ? "start" : "end", color: dentro ? "#fff" : TINTA }));
        else rotulos.push(texto(lateral(c), dentro ? medio + 4 : fin + (sube ? -5 : 14), rotulo, { color: dentro ? "#fff" : TINTA }));
      });
    });
  }
  const cero = n(enValor(Math.max(0, principal.escala.min), principal.escala));
  const base = horizontal ? `M${cero} ${n(p.y)}V${n(p.y + p.alto)}` : `M${n(p.x)} ${cero}H${n(p.x + p.ancho)}`;
  return `${fondo.join("")}${marcas.join("")}<path d="${base}" stroke="#bfbfbf"/>${rotulos.join("")}`;
}

/** Reparte los nombres de la leyenda en renglones centrados, o en una columna si va al lado. */
function dibujarLeyenda(entradas: { nombre: string; color: string }[], marco: Marco, alLado: boolean): string {
  const pieza = (x: number, y: number, e: (typeof entradas)[number], ancho: number) =>
    `<rect x="${n(x)}" y="${n(y - 9)}" width="10" height="10" fill="${e.color}"/>${texto(x + 15, y, recortar(e.nombre, ancho - 15), { ancla: "start" })}`;
  if (alLado) {
    const caben = Math.max(1, Math.floor(marco.alto / 18));
    const inicio = marco.y + Math.max(0, (marco.alto - Math.min(caben, entradas.length) * 18) / 2) + 12;
    return entradas.slice(0, caben).map((e, i) => pieza(marco.x, inicio + i * 18, e, marco.ancho)).join("");
  }
  return renglones(entradas, marco.ancho)
    .map((fila, i) => {
      const total = fila.reduce((t, e) => t + anchoEntrada(e.nombre, marco.ancho), 0);
      let x = marco.x + (marco.ancho - total) / 2;
      return fila.map((e) => {
        const ancho = anchoEntrada(e.nombre, marco.ancho);
        const html = pieza(x, marco.y + 13 + i * 18, e, ancho);
        x += ancho;
        return html;
      }).join("");
    })
    .join("");
}

const anchoEntrada = (nombre: string, maximo: number) => Math.min(anchoTexto(nombre) + 32, maximo);

function renglones<E extends { nombre: string }>(entradas: E[], ancho: number): E[][] {
  const filas: E[][] = [[]];
  let usado = 0;
  for (const e of entradas) {
    const mide = anchoEntrada(e.nombre, ancho);
    if (usado + mide > ancho && filas.at(-1)!.length) {
      filas.push([]);
      usado = 0;
    }
    filas.at(-1)!.push(e);
    usado += mide;
  }
  return filas;
}

/** El SVG de una gráfica (`xl/charts/chartN.xml`) del tamaño que tiene en la hoja. */
export function svgDeGrafico(raiz: ElementoXml, { ancho, alto, tema, leerRango }: { ancho: number; alto: number; tema: TemaDocx; leerRango: LeerRango }): string {
  const grafica = hijo(raiz, "chart");
  const area = hijo(grafica, "plotArea");
  // xlsxwriter omite plotVisOnly al llamar show_hidden_data(); solo filtra ocultas si la etiqueta está activa.
  const soloVisibles = booleanoXml(hijo(grafica, "plotVisOnly")) === true;
  const dibujos = (area?.hijos ?? []).filter(esElemento).filter((e) => e.local.endsWith("Chart"));
  const secundarios = new Set(hijos(area, "valAx").filter((e) => attr(hijo(e, "crosses"), "val") === "max").map((e) => attr(hijo(e, "axId"), "val") ?? ""));
  const grupos: Grupo[] = [];
  for (const d of dibujos) {
    if (!(d.local in TIPOS)) continue;
    const grupo = leerGrupo(d, tema, leerRango, grupos.reduce((t, g) => t + g.series.length, 0), secundarios, soloVisibles);
    if (grupo.series.some((s) => s.valores.some((v) => v !== null))) grupos.push(grupo);
  }

  const unaSerie = grupos.length === 1 && grupos[0].series.length === 1;
  const sinTitulo = booleanoXml(hijo(grafica, "autoTitleDeleted")) === true;
  const titulo = tituloDe(grafica, leerRango) || (unaSerie && !sinTitulo ? grupos[0].series[0].nombre : "");
  const partes = [`<rect x="0.5" y="0.5" width="${n(ancho - 1)}" height="${n(alto - 1)}" fill="#fff" stroke="#d9d9d9"/>`];
  let arriba = 10;
  if (titulo) {
    partes.push(texto(ancho / 2, 25, recortar(titulo, ancho - 24, 15), { letra: 15, color: TINTA, extra: ' font-weight="600"' }));
    arriba = 36;
  }

  const sinSoporte = dibujos.some((d) => !(d.local in TIPOS));
  if (!grupos.length || sinSoporte) {
    partes.push(texto(ancho / 2, alto / 2, recortar(sinSoporte ? "Esta gráfica se ve al abrir el archivo en Excel" : "Gráfica sin datos", ancho - 20)));
  } else {
    const marco: Marco = { x: 10, y: arriba, ancho: ancho - 20, alto: alto - arriba - 10 };
    const torta = grupos.find((g) => g.tipo === "torta");
    const leyenda = hijo(grafica, "legend");
    if (leyenda) {
      const entradas = torta
        ? torta.series[0].categorias.map((nombre, i) => ({ nombre, color: torta.series[0].puntos.get(i) ?? acento(tema, i) }))
        : grupos.flatMap((g) => g.series.map((s) => ({ nombre: s.nombre, color: s.color })));
      const lugar = attr(hijo(leyenda, "legendPos"), "val") ?? "r";
      if (lugar === "t" || lugar === "b") {
        const mide = Math.min(renglones(entradas, marco.ancho).length * 18 + 4, marco.alto / 3);
        partes.push(dibujarLeyenda(entradas, { ...marco, y: lugar === "t" ? marco.y : marco.y + marco.alto - mide, alto: mide }, false));
        marco.alto -= mide + 4;
        if (lugar === "t") marco.y += mide + 4;
      } else {
        const mide = Math.min(Math.max(...entradas.map((e) => anchoTexto(e.nombre))) + 22, marco.ancho * 0.35);
        partes.push(dibujarLeyenda(entradas, { ...marco, x: lugar === "l" ? marco.x : marco.x + marco.ancho - mide, ancho: mide }, true));
        marco.ancho -= mide + 8;
        if (lugar === "l") marco.x += mide + 8;
      }
    }
    partes.push(torta ? dibujarTorta(torta, marco, tema) : dibujarEjes(grupos, area!, marco, leerRango));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(ancho)}" height="${n(alto)}" viewBox="0 0 ${n(ancho)} ${n(alto)}" font-family="Calibri, Carlito, 'Segoe UI', Arial, sans-serif">${partes.join("")}</svg>`;
}
