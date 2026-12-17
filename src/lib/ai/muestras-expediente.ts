import "server-only";
import { fragmentar, indexarTramos, recuperarLocal, type Tramo } from "./recuperacion";

type Fuente = { indice: number; texto: string; limite: number };
type Consulta = { codigo: string; consulta: string };

/**
 * Conserva al menos la mitad del inicio de cada texto recortado. En el resto
 * caben pasajes literales de páginas posteriores. El índice es local, temporal
 * y se comparte entre las consultas de un lote.
 */
export function muestrasExpediente(fuentes: Fuente[], consultas: Consulta[]) {
  const aviso = "\n[Documento recortado. Se muestran el inicio y fragmentos seleccionados por requisito.]\n";
  const muestras = new Map<number, string>();
  if (!consultas.length) return muestras;
  let lote: Tramo[] = [];
  const limites = new Map<string, number>();
  const elegidos = new Map<string, Map<number, string>>();

  function buscar() {
    const indice = indexarTramos(lote);
    for (const { codigo, consulta } of consultas) {
      for (const t of recuperarLocal(indice, consulta, 4)) {
        const pasajes = elegidos.get(t.documento)!;
        if (pasajes.has(t.desde)) continue;
        const ubicacion = t.pagina ? `página ${t.pagina}` : `carácter ${t.desde + 1}`;
        const pasaje = `\n[Coincidencia para ${codigo}, ${ubicacion}]\n${t.fragmento}\n`;
        const usados = [...pasajes.values()].reduce((n, s) => n + s.length, 0);
        if (aviso.length + usados + pasaje.length <= limites.get(t.documento)! / 2) pasajes.set(t.desde, pasaje);
      }
    }
  }

  for (const { indice, texto, limite } of fuentes) {
    const documento = String(indice);
    limites.set(documento, limite);
    elegidos.set(documento, new Map());
    // Incluso una sola hoja de cálculo puede ocupar millones de caracteres.
    for (const tramo of fragmentar({ documento, texto, titulo: "", version: null })) {
      if (tramo.desde < limite / 2 || tramo.desde + tramo.fragmento.length <= limite) continue;
      lote.push(tramo);
      if (lote.length === 800) {
        buscar();
        lote = [];
      }
    }
  }
  if (lote.length) buscar();

  for (const { indice, texto, limite } of fuentes) {
    const pasajes = elegidos.get(String(indice))!;
    if (!pasajes.size) continue;
    const citas = [...pasajes].sort(([a], [b]) => a - b).map(([, pasaje]) => pasaje).join("");
    const corte = Math.min(limite - aviso.length - citas.length, Math.min(...pasajes.keys()));
    muestras.set(indice, texto.slice(0, corte) + aviso + citas);
  }
  return muestras;
}
