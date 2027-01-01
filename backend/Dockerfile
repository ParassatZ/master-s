# Контекст сборки — корень репозитория
FROM node:22-bookworm-slim
# распознавание нот: Python, OpenCV и poppler из пакетов Debian
RUN apt-get update && apt-get install -y --no-install-recommends python3-numpy python3-opencv poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY backend/ ./
COPY research/omr.py /app/research/omr.py
COPY library/ /app/library/
RUN mkdir -p /data && chown -R node:node /data
ENV NODE_ENV=production DATA_DIR=/data
USER node
EXPOSE 5000
CMD ["node", "server.js"]
