# 1. Build the React app to static files.
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# 2. Build the Nest server, then drop the dev dependencies.
FROM node:24-alpine AS server
WORKDIR /server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# 3. Runtime image: the server, its production dependencies and the built web app.
FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    BOOKS_DIR=/data/books \
    WEB_DIR=/app/web
WORKDIR /app
COPY --from=server /server/package.json ./
COPY --from=server /server/node_modules ./node_modules
COPY --from=server /server/dist ./dist
COPY --from=web /web/dist ./web
# Books are written here; mount a volume to keep them between runs.
RUN mkdir -p /data/books && chown -R node:node /data
USER node
VOLUME /data/books
EXPOSE 3000
CMD ["node", "dist/main.js"]
