FROM python:3.11.18-slim AS base

WORKDIR /app

# The slim tag lags Debian security updates. Install those fixes before the scan.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

RUN adduser --disabled-password --gecos "" appuser

COPY requirements.txt alembic.ini ./
# The base image ships setuptools 79. Its vendored jaraco.context 5.3.0 and
# wheel 0.45.1 are HIGH findings. 84.2.1 vendors the fixed releases.
RUN pip install --no-cache-dir --upgrade "setuptools==84.2.1" \
    && pip install --no-cache-dir -r requirements.txt

COPY alembic ./alembic
COPY app/ ./app/

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
