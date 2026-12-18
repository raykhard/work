# Agrigessa server: the app + shared books + email/SMS, in one small container.
# Build:  docker build -t agrigessa .
# Run:    docker run -p 8080:8080 -v agrigessa-data:/data --env-file server/.env agrigessa
FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/data APP_DIR=/app PORT=8080 RUN_AS=node
WORKDIR /app
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY index.html core.js icons.js sw.js manifest.webmanifest icon.svg icon-192.png icon-512.png ./
COPY vendor/exceljs.min.js vendor/
COPY server/server.js server/login.html server/
RUN mkdir -p /data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "/app/server/server.js"]
