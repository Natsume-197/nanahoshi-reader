# The reader's own web: files, and a small server that hands them out.
#   docker build -t reader --build-arg VITE_DICTIONARY='https://…/{language}/word' .
FROM oven/bun:1.4.2-alpine@sha256:d888c0ae6c86d7866ff10c5aafdd9077b36aee6455b33dd270fb93c0dd5cef6f AS installed
WORKDIR /reader
COPY . .
# Whoever builds may keep their files to themselves; the server has to read them.
RUN chmod -R a+rX . && bun install --frozen-lockfile

# What syncing an audiobook needs. The same date always, so that a new version of
# the web does not make a server download these 330 MB again.
FROM installed AS models
RUN bun run models && find apps/web/public/models -exec touch -d @0 {} +

FROM installed AS web
# The page of a dictionary, see "With a dictionary" in the README.
ARG VITE_DICTIONARY
RUN bun run build

FROM caddy:2.10-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d
COPY --link --from=models /reader/apps/web/public/models /web/models
COPY --link --from=web /reader/apps/web/dist /web
COPY --link --from=installed /reader/apps/web/Caddyfile /etc/caddy/Caddyfile
# Caddy's binary may listen on low ports, which a container without privileges refuses.
RUN setcap -r /usr/bin/caddy
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null http://127.0.0.1:8080/
