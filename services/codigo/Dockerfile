# Sandbox donde Hugo ejecuta Python: Docker en local (`pnpm codigo:construir`) y
# Vercel Sandbox en producción. No es un servicio: la app abre uno sin red por
# ejecución y lo borra al terminar. Las restricciones van en src/lib/codigo/.
FROM python:3.13-slim-trixie

# Recalcula los Excel antes de entregarlos.
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-calc && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt

RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin hugo
COPY corredor.py /app/corredor.py
# En Docker lo tapa un tmpfs. En la microVM de Vercel se usa esta carpeta, y su
# documentación no dice con qué usuario corre: por eso cualquiera puede escribir.
RUN mkdir -m 1777 /trabajo
USER hugo
WORKDIR /trabajo
ENTRYPOINT ["python3", "-I", "/app/corredor.py"]
