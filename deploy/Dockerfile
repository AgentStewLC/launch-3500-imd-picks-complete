# One image for the IMD PICKS backend services (indexer/keeper/archive, ingestion, learning engine, monitor, backups).
# Node 22 runs the TypeScript sources directly (type stripping) and provides node:sqlite; the only runtime dependency
# is viem, installed from the committed web/package-lock.json.
FROM node:22-bookworm-slim
ENV NODE_ENV=production NODE_NO_WARNINGS=1
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY web/server ./server
COPY web/src/engine ./src/engine
COPY deploy/scripts /app/deploy/scripts
RUN mkdir -p /data /backups && chown -R node:node /data /backups
USER node
VOLUME ["/data"]
CMD ["node", "server/indexer.ts"]
