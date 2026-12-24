# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS build
WORKDIR /app/admin

COPY admin/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --legacy-peer-deps

COPY admin/ ./
ARG VITE_ADMIN_BASE=/
ENV VITE_ADMIN_BASE=$VITE_ADMIN_BASE
RUN npm run build

# NOTE: nginx 1.31.7 is affected by CVE-2026-123007 only when HTTP/2 is enabled.
# These containers listen on HTTP/1.1 behind OpenResty. Upgrade to 1.31.9+ when
# a patched nginx-unprivileged image is published.
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS runtime
COPY admin/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/admin/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
