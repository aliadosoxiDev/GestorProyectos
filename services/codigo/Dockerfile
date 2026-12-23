# Sandbox local donde Hugo ejecuta Python (`pnpm codigo:construir`). No es un
# servicio: la app abre un contenedor sin red por ejecución y lo borra al
# terminar. Las restricciones van en src/lib/codigo/ejecutor.ts.
FROM python:3.13-slim-trixie

# Recalcula los Excel antes de entregarlos.
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-calc && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt

RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin hugo
COPY corredor.py /app/corredor.py
USER hugo
WORKDIR /trabajo
ENTRYPOINT ["python3", "-I", "/app/corredor.py"]
