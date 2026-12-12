# syntax=docker/dockerfile:1
#
# Builds the Expo web export of the mobile app and copies it into the web-dist volume that
# Caddy serves on APP_DOMAIN. Build context: repository root (ignore file:
# infra/web/Dockerfile.dockerignore). Run through compose:
#
#   docker compose ... --profile web build web-build
#   docker compose ... --profile web run --rm web-build
#
# EXPO_PUBLIC_* values are baked in at build time, so rebuild after changing them.

FROM node:24-bookworm-slim AS build

ENV CI=1 \
    EXPO_NO_TELEMETRY=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable

WORKDIR /w
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/mobile/package.json apps/mobile/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter mobile

COPY apps/mobile apps/mobile

ARG EXPO_PUBLIC_API_URL
ARG EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=""
ARG EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=""
RUN test -n "$EXPO_PUBLIC_API_URL" || (echo "EXPO_PUBLIC_API_URL is required" >&2; exit 1)
ENV EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL \
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID \
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=$EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID

WORKDIR /w/apps/mobile
RUN pnpm exec expo export --platform web --output-dir dist

# Tiny final image: on run, replace the volume's contents with the fresh export.
FROM busybox:1.37
COPY --from=build /w/apps/mobile/dist /dist
CMD ["sh", "-c", "find /out -mindepth 1 -delete && cp -a /dist/. /out/ && echo \"web app copied ($(find /out -type f | wc -l) files)\""]
