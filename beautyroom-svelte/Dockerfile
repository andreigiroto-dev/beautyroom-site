# =============================================================================
# Dockerfile Multi-Stage Seguro - Beauty Room (SvelteKit adapter-node)
# =============================================================================

# --- Stage 1: Build ---
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

# --- Stage 2: Runtime Mínimo (usuário não-root) ---
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk upgrade --no-cache

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Copia apenas artefatos de produção e dependências de runtime
COPY --from=builder --chown=node:node /app/build ./build
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json

USER node
EXPOSE 3000

HEALTHCHECK --interval=25s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 || exit 1

CMD ["node", "build/index.js"]
