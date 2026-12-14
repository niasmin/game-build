FROM node:24-bookworm-slim
WORKDIR /game
COPY --chown=node:node package.json package-lock.json ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci --omit=dev --ignore-scripts
COPY --chown=node:node public ./public
COPY --chown=node:node server.mjs storage.mjs backup.mjs cloud.mjs ./
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production PORT=3000 SAVE_DIR=/data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --start-period=20s --timeout=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/api/session').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server.mjs"]
