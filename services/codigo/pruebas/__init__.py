"""
Pruebas de lo que corre dentro del sandbox. Necesitan LibreOffice y las librerías de la imagen, así que corren en ella.
Desde la raíz del repositorio, después de construirla (<imagen> es la que se construyó):

    docker run --rm --network none -e HOME=/tmp -e PYTHONPATH=/app -v "$PWD/services/codigo/pruebas:/p/pruebas:ro" \
      -w /p --entrypoint python3 <imagen> -m unittest discover -s pruebas -t .
"""
