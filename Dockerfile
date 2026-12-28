# One image: FastAPI serves the API and the built Angular app from the same address.

FROM node:26-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.15-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    SECURE_COOKIES=true LOG_LLM_TEXT=false
WORKDIR /srv
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ backend/
COPY --from=web /web/dist/frontend/browser frontend/dist/frontend/browser
RUN useradd --system brain
USER brain
WORKDIR /srv/backend
EXPOSE 8000
# Loading the sample notes does nothing when they haven't changed. If Gemini is down
# the app still starts, with the notes it already has.
CMD ["sh", "-c", "python -m demo.seed || echo 'sample notes not refreshed'; exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
