# syntax=docker/dockerfile:1

FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app

# Dépendances puis code : la couche des dépendances reste en cache tant que pyproject.toml ne change pas
COPY pyproject.toml ./
RUN mkdir app && touch app/__init__.py && pip install . && pip uninstall -y notification-service && rm -rf app build
COPY app app
RUN pip install --no-deps . && rm -rf build

RUN groupadd --system app && useradd --system --gid app --no-create-home app
USER app
EXPOSE 8083
# SMTP_HOST, SMTP_PORT, MAIL_FROM et FRONT_BASE_URL sont fournis au démarrage
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8083", "--no-access-log"]
