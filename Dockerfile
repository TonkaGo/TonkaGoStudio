# syntax=docker/dockerfile:1.7
# The built Studio for project images:
#   COPY --from=ghcr.io/tonkago/studio:<version> /dist /app/admin-dist
FROM --platform=$BUILDPLATFORM oven/bun:1.4.5 AS build
WORKDIR /app/studio
COPY . ./
RUN bun install --frozen-lockfile && bun run build

FROM scratch
COPY --from=build /app/studio/dist /dist
