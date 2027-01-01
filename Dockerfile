# ECR's copy of the Docker Hub image, because Docker Hub limits how often CI can download.
FROM public.ecr.aws/docker/library/node:24-alpine AS base
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/scoring/package.json packages/scoring/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base
RUN pnpm install --frozen-lockfile --prod --filter api
COPY apps/api/drizzle apps/api/drizzle
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=256 PORT=3000
USER node
EXPOSE 3000
# Checks the website, not /api/health, because a restart doesn't help when the database is down.
HEALTHCHECK --start-period=60s --start-interval=2s CMD wget --quiet --output-document=/dev/null http://127.0.0.1:3000/
CMD ["sh", "-c", "node apps/api/dist/database/migrate.js && exec node apps/api/dist/main.js"]
