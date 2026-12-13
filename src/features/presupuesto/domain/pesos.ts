const PESOS = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

/** Un valor en pesos colombianos sin decimales: "$ 1.200.000". */
export const pesos = (valor: number) => PESOS.format(Math.round(valor));

/** Una fracción como porcentaje: 0.1 es "10 %". */
export const porcentaje = (fraccion: number) => `${(fraccion * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;

const UNIDADES = [
  "", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** "uno" pierde la o antes de un sustantivo: veintiún mil, un millón, ciento un pesos. */
const apocope = (letras: string) => letras.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

function menorDeMil(n: number): string {
  if (n === 100) return "cien";
  const centena = CENTENAS[Math.floor(n / 100)];
  const resto = n % 100;
  const decena =
    resto < 30 ? UNIDADES[resto] : `${DECENAS[Math.floor(resto / 10)]}${resto % 10 ? ` y ${UNIDADES[resto % 10]}` : ""}`;
  return [centena, decena].filter(Boolean).join(" ");
}

function menorDeUnMillon(n: number): string {
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  return [miles === 1 ? "mil" : miles ? `${apocope(menorDeMil(miles))} mil` : "", menorDeMil(resto)].filter(Boolean).join(" ");
}

/**
 * Un valor en pesos escrito en letras, como lo pide el documento técnico:
 * 1.250.000 es "un millón doscientos cincuenta mil pesos". Sin centavos.
 * Llega hasta 999.999.999.999 (mil millones es "mil millones", no "un billón").
 */
export function pesosEnLetras(valor: number): string {
  const n = Math.round(valor);
  if (n < 0 || n >= 1e12) throw new RangeError(`Valor fuera de rango para escribir en letras: ${valor}`);
  if (n === 0) return "cero pesos";
  if (n === 1) return "un peso";
  const millones = Math.floor(n / 1e6);
  const resto = n % 1e6;
  const letras = [
    millones === 1 ? "un millón" : millones ? `${apocope(menorDeUnMillon(millones))} millones` : "",
    apocope(menorDeUnMillon(resto)),
  ]
    .filter(Boolean)
    .join(" ");
  return `${letras}${resto === 0 ? " de" : ""} pesos`;
}
