import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * El dibujo de un árbol de la MGA, sin saber qué hay en cada nodo: un nivel
 * arriba, el centro y otro abajo, unidos por líneas. Con espacio, hasta tres
 * ramas son una columna cada una, y desde cuatro van de a dos a los lados de
 * una línea central: más columnas no dejan leer nodos de 30 a 70 palabras. En
 * un panel angosto van una debajo de otra y la línea baja por la izquierda.
 * Siempre, lo indirecto queda más lejos del centro que lo directo.
 */

export type RamaArbolDibujada = { id: string; directa: ReactNode; indirectas: { id: string; nodo: ReactNode }[]; agregar?: ReactNode };
type Lado = "arriba" | "abajo";

const MAX_COLUMNAS = 3;

const LINEA = "pointer-events-none absolute bg-slate-300 dark:bg-slate-600";

export function DibujoArbol({
  id,
  titulo,
  ayuda,
  arriba,
  centro,
  abajo,
}: {
  id: string;
  titulo: string;
  ayuda: string;
  arriba: { titulo: string; ramas: RamaArbolDibujada[]; vacio: ReactNode; agregar?: ReactNode };
  centro: ReactNode;
  abajo: { titulo: string; ramas: RamaArbolDibujada[]; vacio: ReactNode; agregar?: ReactNode };
}) {
  return (
    <section aria-labelledby={id} className="relative">
      <h3 id={id} className="text-base font-semibold text-slate-900 dark:text-slate-100">
        {titulo}
      </h3>
      <p className="mt-0.5 mb-4 text-sm text-slate-600 dark:text-slate-300">{ayuda}</p>
      {arriba.agregar && <div className="mb-2">{arriba.agregar}</div>}
      <Nivel lado="arriba" {...arriba} />
      {/* A todo el ancho: así lo toca la línea, vaya por el medio o por la izquierda. */}
      {centro}
      <Nivel lado="abajo" {...abajo} />
      {abajo.agregar && <div className="mt-3">{abajo.agregar}</div>}
    </section>
  );
}

function Nivel({ lado, titulo, ramas, vacio }: { lado: Lado; titulo: string; ramas: RamaArbolDibujada[]; vacio: ReactNode }) {
  const lista = ramas.length > 0 ? ramas : [{ id: "vacio", directa: vacio, indirectas: [] }];
  const enPares = lista.length > MAX_COLUMNAS;
  const ultimaFila = Math.floor((lista.length - 1) / 2);
  const tronco = <div aria-hidden="true" className="mx-auto hidden h-4 w-px bg-slate-300 @min-[44rem]/arbol:block dark:bg-slate-600" />;
  return (
    <div className="@container/arbol relative">
      <h4 className="sr-only">{titulo}</h4>
      {lado === "abajo" && tronco}
      <ul
        style={{ "--columnas": enPares ? 2 : lista.length } as CSSProperties}
        className={cn("grid @min-[44rem]/arbol:grid-cols-[repeat(var(--columnas),minmax(0,1fr))]", !enPares && "@min-[44rem]/arbol:gap-x-3")}
      >
        {lista.map((rama, i) => (
          <li
            key={rama.id}
            className={cn(
              "relative flex min-w-0 pl-6",
              lado === "arriba" ? "flex-col-reverse pb-3" : "flex-col pt-3",
              enPares ? "@min-[44rem]/arbol:odd:pr-6 @min-[44rem]/arbol:odd:pl-0" : cn("@min-[44rem]/arbol:pl-0", lado === "arriba" ? "@min-[44rem]/arbol:pb-5" : "@min-[44rem]/arbol:pt-5"),
            )}
          >
            <LineaLateral lado={lado} extremo={lado === "arriba" ? i === 0 : i === lista.length - 1} className="@min-[44rem]/arbol:hidden" />
            {enPares ? (
              <LineaLateral
                lado={lado}
                borde={i % 2 === 0 ? "right-0" : "-left-px"}
                extremo={Math.floor(i / 2) === (lado === "arriba" ? 0 : ultimaFila)}
                className="hidden @min-[44rem]/arbol:block"
              />
            ) : (
              <LineaColumna lado={lado} primera={i === 0} ultima={i === lista.length - 1} />
            )}
            {rama.directa}
            {rama.indirectas.length > 0 && (
              <ul>
                {rama.indirectas.map((h, j) => (
                  <li key={h.id} className={cn("relative pl-6", lado === "arriba" ? "pb-3" : "pt-3")}>
                    <LineaLateral lado={lado} extremo={lado === "arriba" ? j === 0 : j === rama.indirectas.length - 1} />
                    {h.nodo}
                  </li>
                ))}
              </ul>
            )}
            <div className="py-1.5 empty:hidden">{rama.agregar}</div>
          </li>
        ))}
      </ul>
      {lado === "arriba" && tronco}
    </div>
  );
}

/** La línea que corre junto a las tarjetas y entra a cada una. En la rama más lejana del centro termina en ella. */
function LineaLateral({ lado, extremo, borde = "left-2", className }: { lado: Lado; extremo: boolean; borde?: "left-2" | "-left-px" | "right-0"; className?: string }) {
  return (
    <span aria-hidden="true" className={className}>
      <span className={cn(LINEA, borde, "w-px", lado === "arriba" ? "bottom-0" : "top-0", extremo ? "h-7" : "h-full")} />
      <span className={cn(LINEA, borde, "h-px", borde === "left-2" ? "w-4" : "w-6", lado === "arriba" ? "bottom-7" : "top-7")} />
    </span>
  );
}

/** El tramo horizontal que une las columnas y el que baja o sube a cada una. */
function LineaColumna({ lado, primera, ultima }: { lado: Lado; primera: boolean; ultima: boolean }) {
  const borde = lado === "arriba" ? "bottom-0" : "top-0";
  return (
    <span aria-hidden="true" className="hidden @min-[44rem]/arbol:block">
      <span className={cn(LINEA, borde, "h-px", primera ? "left-1/2" : "-left-1.5", ultima ? "right-1/2" : "-right-1.5")} />
      <span className={cn(LINEA, borde, "left-1/2 h-5 w-px")} />
    </span>
  );
}
