# Servicio de compilación LaTeX de Hugo. Se despliega aparte (Render) y en
# local con `pnpm latex:start`. Ver docs/decisiones/2026-12-documentos-en-latex.md.
#
# TeX Live sale de los paquetes de Debian: versión fija por la distribución,
# sin descargas al compilar y solo los paquetes que usa la clase `hugo`.
FROM debian:trixie-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    latexmk \
    texlive-xetex \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-pictures \
    texlive-lang-spanish \
    texlive-fonts-recommended \
    fonts-lato \
    fontconfig \
    python3 \
    python3-fastapi \
    python3-uvicorn \
  && rm -rf /var/lib/apt/lists/*

# La clase vive en el árbol local de TeX: los documentos la usan con \documentclass{hugo}.
COPY clase/ /usr/local/share/texmf/tex/latex/hugo/
RUN mktexlsr /usr/local/share/texmf

# kpathsea toma estas variables del entorno. Sin shell-escape, y TeX no lee ni
# escribe fuera del directorio de trabajo (ni rutas absolutas, ni `..`, ni ocultos).
# Con max_print_line, TeX no corta el log a 79 columnas ni parte los errores.
ENV shell_escape=f \
    openin_any=p \
    openout_any=p \
    max_print_line=10000

RUN useradd --create-home --shell /usr/sbin/nologin compilador
USER compilador
RUN fc-cache

WORKDIR /app
COPY servicio.py .

# Render define PORT. En local, compose publica el 8080.
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec python3 -m uvicorn servicio:app --host 0.0.0.0 --port ${PORT} --no-access-log"]
