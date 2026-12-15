# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app

# --- Dépendances (couche mise en cache tant que le lockfile ne change pas) ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

# --- Build : n'appelle pas l'API (données lues à la requête) ---
FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# --- Exécution : serveur standalone, utilisateur non root ---
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
# CATALOGUE_API_URL, RESERVATION_API_URL et STRIPE_PUBLISHABLE_KEY sont fournis au
# démarrage (ex. http://catalogue-service:8080 et http://reservation-service:8081) :
# aucune clé n'est intégrée à l'image.
CMD ["node", "server.js"]
