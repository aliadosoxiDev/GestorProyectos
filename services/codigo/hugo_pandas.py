"""Lo que en el Excel es texto llega a pandas como texto, y una cuenta o un cruce que lo mezcle con números falla a la vista.

Sin esto read_excel convierte en silencio: «063001052445» pierde el cero del código DANE y «1.204» estudiantes se lee
1,204. Así se quedaron sedes por fuera de un listado. Solo queda como texto la columna que pandas dañaría. Se engancha
al final del lector de pandas (ver el Dockerfile). Si el script pide separador de miles, ya sabe lo que lee.
"""

import re
from collections import defaultdict

# Un número escrito como texto que no pierde nada al convertirlo: ni ceros adelante, ni separadores, ni dígitos.
LLANO = re.compile(r"\s*-?(?:0|[1-9]\d{0,14})\s*")
# Un año tampoco es una cifra que se sume.
CIFRA = re.compile(r"(?!\s*(?:19|20)\d\d\s*$)\s*\$?\s*-?\d+(?:[.,]\d+)*\s*")
# Un código con cero adelante o un ítem como 1.1.2: nadie los suma, y pegados no hacen daño.
CODIGO = re.compile(r"\s*(?:0\d.*|\d+(?:\.\d{1,2}){2,})\s*")
ITEM = re.compile(r"\s*\d{1,2}(?:\.\d{1,2})?\s*")
CON_DECIMALES = re.compile(r"\s*-?(?:0\.\d+|\d+\.(?:\d{1,2}|\d{4,}))\s*")


def _terminar(tabla, pedidas, indice):
    """El tipo de cada columna según sus celdas: números, fechas y sí o no quedan igual que siempre."""
    import pandas as pd

    for i, titulo in enumerate(tabla.columns):
        columna = tabla.iloc[:, i]
        if titulo in pedidas or i in pedidas or not (pd.api.types.is_string_dtype(columna.dtype) or columna.dtype == object):
            continue
        textos = [v for v in columna if isinstance(v, str)]
        if textos and all(LLANO.fullmatch(v) if isinstance(v, str) else isinstance(v, (int, float)) and not isinstance(v, bool) for v in columna):
            tabla.isetitem(i, pd.to_numeric(columna))
    tabla = tabla.infer_objects()
    if indice is not None:
        tabla = tabla.set_index([tabla.columns[indice] if isinstance(indice, int) else indice])
        tabla.index.names = [None if str(n).startswith("Unnamed: ") else n for n in tabla.index.names]
    return tabla


def _no_cruzan(uno, otro) -> str:
    """Por qué no coincide nada entre unos códigos escritos como texto y otros que son números. Vacío si sí pueden coincidir."""
    from pandas.api.types import infer_dtype, is_numeric_dtype

    uno, otro = (x if hasattr(x, "dtype") else list(x) for x in (uno, otro))
    if not len(uno) or not len(otro) or (hasattr(otro, "dtype") and is_numeric_dtype(uno) == is_numeric_dtype(otro)):
        return ""
    for textos, numeros in ((uno, otro), (otro, uno)):
        if infer_dtype(textos) == "string" and infer_dtype(numeros) in ("integer", "floating"):
            codigos = [v for v in textos if isinstance(v, str)]
            if all(v.strip().isdigit() for v in codigos):
                return f"Un lado trae los códigos como texto, como «{codigos[0].strip()}», y el otro como números: no coincide ninguno. Pasa los dos lados a texto: lambda v: str(int(v)).zfill({max(len(v.strip()) for v in codigos)})"
    return ""


def _cifras(valores) -> list[str]:
    """Las cifras escritas como texto de una columna. Ninguna si son nombres, notas, códigos, cédulas, teléfonos o ítems."""
    textos = [v for v in valores if isinstance(v, str) and v.strip()]
    cifras = [v for v in textos if CIFRA.fullmatch(v)]
    if 2 * len(cifras) < len(textos) or any(map(CODIGO.fullmatch, cifras)) or all(re.fullmatch(r"\s*\d{7,}\s*", v) for v in cifras):
        return []
    # Los ítems van en orden y sin saltarse capítulos: 1.1, 1.2, 2.1.
    items = [tuple(map(int, v.split("."))) for v in cifras if ITEM.fullmatch(v)]
    seguidos = len(items) == len(cifras) and any("." in v for v in cifras) and items == sorted(items) and all(b[0] - a[0] <= 1 for a, b in zip(items, items[1:]))
    return [] if seguidos else cifras


def _sumar(valores) -> str:
    """Por qué no se puede sumar ni multiplicar esa columna. Vacío si no trae cifras en texto."""
    if not (cifras := _cifras(valores)):
        return ""
    # En «0.500» el punto es decimal: quitarlo daría 500.
    quitar = "" if any(map(CON_DECIMALES.fullmatch, cifras)) else ".replace('.', '')"
    duda = ", y sin el primer replace si ahí el punto es decimal" if quitar and any("." in v for v in cifras) else ""
    return f"Esta columna trae números escritos como texto, como «{cifras[0]}»: sumarla los pega y multiplicarla los repite. Conviértela primero, celda por celda{duda}: lambda v: float(v{quitar}.replace(',', '.')) if isinstance(v, str) else v"


def _operar(columna, otra, operacion: str) -> str:
    if getattr(columna.dtype, "kind", "O") not in "OTU":
        return ""
    if operacion in ("mul", "rmul"):
        return _sumar(columna)
    # Pegar dos códigos es normal, y pegar 1.200 con 2.300 no.
    pega = operacion in ("add", "radd") and hasattr(otra, "dtype") and all(any(re.search("[.,]", v) for v in _cifras(x)) for x in (columna, otra))
    return _sumar(columna) if pega else ""


def _vigilar(clase, nombre: str, problema) -> None:
    """Hace que ese método falle con una explicación cuando su resultado estaría mal."""
    original = getattr(clase, nombre)

    def metodo(self, *args, **opciones):
        if texto := problema(self, args, opciones):
            raise TypeError(texto)
        return original(self, *args, **opciones)

    setattr(clase, nombre, metodo)


def enganchar(lector) -> None:
    from pandas import Index, Series
    from pandas.core.arrays.string_ import StringArray
    from pandas.core.arrays.string_arrow import ArrowStringArray

    for clase in (StringArray, ArrowStringArray):
        _vigilar(clase, "_reduce", lambda s, a, o: _sumar(s) if a[0] == "sum" else "")
        _vigilar(clase, "_groupby_op", lambda s, a, o: _sumar(s) if o.get("how") == "sum" else "")
    for clase in (StringArray, ArrowStringArray, Series):
        _vigilar(clase, "_arith_method", lambda s, a, o: _operar(s, a[0], a[1].__name__))
    _vigilar(Series, "isin", lambda s, a, o: _no_cruzan(s, (*a, *o.values())[0]))
    # Por aquí pasan map y reindex, y por join el cruce de dos tablas por su índice. merge ya lo revisa pandas.
    for nombre in ("get_indexer", "join"):
        _vigilar(Index, nombre, lambda s, a, o: _no_cruzan(s, a[0] if a else o.get("target", o.get("other", ()))))
    original = lector.parse

    def parse(self, *args, dtype=None, index_col=None, **opciones):
        a_su_manera = opciones.get("thousands") is not None or opciones.get("decimal", ".") != "." or isinstance(opciones.get("header"), list)
        if a_su_manera or not (dtype is None or isinstance(dtype, dict)) or index_col is False or isinstance(index_col, (list, tuple)):
            return original(self, *args, dtype=dtype, index_col=index_col, **opciones)
        # Las columnas que el script no nombró también se leen sin convertir. Al índice pandas lo convierte siempre: se pone después.
        pedidas = {**(dtype or {}), **(opciones.get("converters") or {})}
        leido = original(self, *args, dtype=defaultdict(lambda: object, dtype) if dtype else object, **opciones)
        return {hoja: _terminar(t, pedidas, index_col) for hoja, t in leido.items()} if isinstance(leido, dict) else _terminar(leido, pedidas, index_col)

    lector.parse = parse
