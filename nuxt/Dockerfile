FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV npm_config_update_notifier=false

FROM base AS deps
COPY package.json package-lock.json ./
# The lockfile is produced by npm 11. Node 22's bundled npm 10 rejects it.
RUN npm install -g npm@11.19.0 && npm ci

FROM deps AS development
COPY . .
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]

FROM deps AS build
COPY . .
ENV DEPLOYMENT_ENV=local \
    ALLOW_UNRESTRICTED_SIGNUP=false \
    BETTER_AUTH_SECRET=local-development-secret-not-for-production-use \
    BETTER_AUTH_URL=http://localhost:3000 \
    STORAGE_MODE=emulator \
    STORAGE_API_ENDPOINT=http://127.0.0.1:4443 \
    STORAGE_PUBLIC_ENDPOINT=http://127.0.0.1:4443 \
    STORAGE_BUCKET=user-files \
    DATABASE_URL=postgresql://alexhaase:alexhaase@127.0.0.1:5432/alexhaase \
    DB_CONNECTION_MODE=tcp
RUN npm run build && npm run build:migrate

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm install -g npm@11.19.0 && npm ci --omit=dev

FROM base AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
RUN useradd --uid 1001 --create-home nuxt
COPY --from=prod-deps --chown=nuxt:nuxt /app/node_modules ./node_modules
COPY --from=build --chown=nuxt:nuxt /app/.output ./.output
COPY --from=build --chown=nuxt:nuxt /app/migrate.mjs ./migrate.mjs
COPY --from=build --chown=nuxt:nuxt /app/drizzle ./drizzle
COPY --from=build --chown=nuxt:nuxt /app/package.json ./package.json
USER nuxt
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
