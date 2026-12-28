# Servicio de compilación LaTeX de Hugo. Se despliega aparte (Render) y en
# local con `pnpm latex:start`. Ver docs/decisiones/2026-12-documentos-en-latex.md.
#
# TeX Live sale de los paquetes de Debian: versión fija por la distribución,
# sin descargas al compilar y solo los paquetes que usa la clase `hugo`.
FROM debian:trixie-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    pandoc \
    latexmk \
    texlive-xetex \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-pictures \
    texlive-lang-spanish \
    texlive-fonts-recommended \
    fonts-lato \
    fonts-montserrat \
    fonts-open-sans \
    fonts-roboto-unhinted \
    fonts-inter \
    fonts-crosextra-carlito \
    fonts-crosextra-caladea \
    fonts-liberation \
    fonts-dancingscript \
    fonts-font-awesome \
    fontconfig \
    python3 \
    python3-fastapi \
    python3-uvicorn \
  && rm -rf /var/lib/apt/lists/* /usr/share/fonts/woff

# Las letras en woff se borran: fontconfig las elegía y xdvipdfmx no sabe ponerlas en el PDF.

# EB Garamond completa, de CTAN: a la negrita de Debian le faltan la ñ y las tildes.
COPY letras/ /usr/share/fonts/opentype/ebgaramond/

# La clase vive en el árbol local de TeX: los documentos la usan con \documentclass{hugo}.
COPY clase/ /usr/local/share/texmf/tex/latex/hugo/
RUN mktexlsr /usr/local/share/texmf

# El entorno de TeX (sin shell-escape, openin_any y openout_any) lo fija
# ENTORNO_TEX en servicio.py: TeX no hereda nada del servidor.

RUN useradd --create-home --shell /usr/sbin/nologin compilador
USER compilador
RUN fc-cache

WORKDIR /app
COPY servicio.py .

# Render define PORT. En local, compose publica el 8080.
# `exec` deja a python3 como PID 1 (sin un `sh` padre volcable con LATEX_TOKEN) y
# uvicorn corre en un solo proceso: compila un documento a la vez.
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec python3 -m uvicorn servicio:app --host 0.0.0.0 --port ${PORT} --no-access-log"]
