# The production web client: the built dist/ served by Caddy, which also proxies
# /v1 to Identity and /ws and /public to the Gateway, so the browser sees one
# origin (the refresh cookie and the socket depend on that). TLS ends in front of
# this image.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . ./
RUN npm run build

FROM caddy:2.10-alpine
# The upstream image gives caddy a file capability to bind low ports. This one
# listens on 8088, and a file capability makes exec fail under Kubernetes'
# allowPrivilegeEscalation: false.
RUN apk add --no-cache libcap-utils && setcap -r /usr/bin/caddy && apk del libcap-utils
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv
# Any non-root user can run it: Caddy keeps its state under /tmp.
ENV XDG_CONFIG_HOME=/tmp/caddy XDG_DATA_HOME=/tmp/caddy
USER 65532:65532
EXPOSE 8088
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8088/healthz"]
