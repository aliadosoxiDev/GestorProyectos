# Sandbox donde Hugo ejecuta Python: Docker en local (`pnpm codigo:construir`) y
# Vercel Sandbox en producción. No es un servicio: la app abre uno sin red por
# ejecución y lo borra al terminar. Las restricciones van en src/lib/codigo/.
FROM python:3.13-slim-trixie

# LibreOffice recalcula los Excel antes de entregarlos. Carlito es la letra de las gráficas.
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-calc fonts-crosextra-carlito && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt

# Cada gráfica se revisa al guardarla, también si el script importa matplotlib a su manera.
COPY hugo_graficas.py /tmp/hugo_graficas.py
RUN sitio=$(python3 -c "import sysconfig; print(sysconfig.get_path('purelib'))") \
  && install -m 644 /tmp/hugo_graficas.py "$sitio/hugo_graficas.py" && rm /tmp/hugo_graficas.py \
  && printf '\n\nimport hugo_graficas\nhugo_graficas.enganchar(Figure)\n' >> "$sitio/matplotlib/figure.py"

# El índice de fuentes se arma aquí: en cada ejecución tardaría varios segundos.
COPY matplotlibrc /app/matplotlib/matplotlibrc
RUN MPLCONFIGDIR=/app/matplotlib python3 -c "import matplotlib.pyplot" && chmod -R a+rX /app/matplotlib

RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin hugo
COPY corredor.py /app/corredor.py
# En Docker lo tapa un tmpfs. En la microVM de Vercel se usa esta carpeta, y su
# documentación no dice con qué usuario corre: por eso cualquiera puede escribir.
RUN mkdir -m 1777 /trabajo
USER hugo
WORKDIR /trabajo
ENTRYPOINT ["python3", "-I", "/app/corredor.py"]
