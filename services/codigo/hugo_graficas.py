"""Revisa cada gráfica antes de guardarla: Hugo no ve lo que dibuja.

Se engancha a Figure.savefig (ver el Dockerfile). Si un texto se sale de la
página, se monta sobre otro o tapa una barra, el script falla y dice cuál.
"""

from matplotlib import colors, rcParams
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.patches import Rectangle
from matplotlib.text import Text

HOLGURA = 3
MAX_AVISOS = 8


class GraficaMalArmada(ValueError):
    pass


def _luminancia(rgb) -> float:
    canales = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2]


def _contraste(texto, relleno) -> float:
    r = colors.to_rgba(relleno)
    # Un relleno transparente se ve mezclado con el blanco de la página.
    fondo = [c * r[3] + 1 - r[3] for c in r[:3]]
    a, b = _luminancia(colors.to_rgb(texto)), _luminancia(fondo)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)


def _comun(a, b) -> float:
    ancho = min(a.x1, b.x1) - max(a.x0, b.x0)
    alto = min(a.y1, b.y1) - max(a.y0, b.y0)
    return ancho * alto if ancho > 0 and alto > 0 else 0.0


def _textos_dibujados(fig):
    """Los textos que de verdad salen: un eje guarda además rótulos que no dibuja."""
    vistos = []
    original = Text.draw

    def anotar(self, renderer, *args, **kwargs):
        if self.get_visible() and self.get_text().strip():
            vistos.append((self, Text.get_window_extent(self, renderer)))
        return original(self, renderer, *args, **kwargs)

    lienzo = fig.canvas
    Text.draw = anotar
    try:
        FigureCanvasAgg(fig).draw()
    finally:
        Text.draw = original
        fig.set_canvas(lienzo)
    return vistos


def problemas(fig, recorta_al_contenido: bool) -> list[str]:
    textos = _textos_dibujados(fig)
    nombre = lambda t: "«" + " ".join(t.get_text().split())[:60] + "»"
    avisos = []
    if not recorta_al_contenido:
        for t, caja in textos:
            if caja.x0 < -HOLGURA or caja.y0 < -HOLGURA or caja.x1 > fig.bbox.x1 + HOLGURA or caja.y1 > fig.bbox.y1 + HOLGURA:
                avisos.append(f"{nombre(t)} se sale de la página y queda cortado")
    # La caja de un texto inclinado es mucho mayor que sus letras: esos no se comparan.
    rectos = [(t, c) for t, c in textos if t.get_rotation() % 90 == 0 and c.width > 0 and c.height > 0]
    for i, (t, caja) in enumerate(rectos):
        for otro, caja2 in rectos[i + 1:]:
            if _comun(caja, caja2) > 0.15 * min(caja.width * caja.height, caja2.width * caja2.height):
                avisos.append(f"{nombre(t)} se monta sobre {nombre(otro)}")
    barras = [p for ax in fig.axes for p in ax.patches if isinstance(p, Rectangle) and p.get_visible() and p.get_fill() and colors.to_rgba(p.get_facecolor())[3] > 0]
    cajas = [(p, p.get_window_extent()) for p in barras[:500]]
    for t, caja in rectos:
        if t.get_bbox_patch() is not None:
            continue
        for barra, caja2 in cajas:
            parte = _comun(caja, caja2) / (caja.width * caja.height)
            # Una cifra dentro de su barra está bien si se lee. Un texto a medias sobre ella, no.
            if parte > 0.1 and _contraste(t.get_color(), barra.get_facecolor()) < (3 if parte > 0.95 else 6):
                avisos.append(f"{nombre(t)} queda encima de una barra y no se lee")
                break
    return avisos


def enganchar(clase) -> None:
    original = clase.savefig

    def savefig(self, *args, **kwargs):
        avisos = problemas(self, kwargs.get("bbox_inches", rcParams["savefig.bbox"]) == "tight")
        if avisos:
            resto = f"\n... y {len(avisos) - MAX_AVISOS} más." if len(avisos) > MAX_AVISOS else ""
            raise GraficaMalArmada(
                "La gráfica no se guardó porque quedó mal armada:\n- " + "\n- ".join(avisos[:MAX_AVISOS]) + resto
                + "\nAcorta el título o pártelo en dos renglones, agranda la figura o cambia de lado las cifras. "
                "Un párrafo de explicación no va dentro de matplotlib: guarda la gráfica en PNG y arma el PDF con generarDocumento, "
                "con la explicación en textoDespues de su sección."
            )
        return original(self, *args, **kwargs)

    clase.savefig = savefig
