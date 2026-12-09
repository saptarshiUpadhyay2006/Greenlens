# GreenLens ML service. Docker is required because OCR needs the Tesseract binary,
# which Render's native Python runtime does not provide.
#   Render: New Web Service -> Docker, Root Directory = Backend, Dockerfile path = Dockerfile
FROM python:3.11-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng libgomp1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .
COPY greenlens_ml ./greenlens_ml
COPY artifacts ./artifacts

RUN useradd --create-home appuser
USER appuser

# Required at runtime: ML_INTERNAL_TOKEN (shared with the gateway), ALLOWED_ORIGINS (comma separated)
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
