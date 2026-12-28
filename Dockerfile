FROM node:22-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY servidor.js ./
COPY publico ./publico
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s CMD wget -qO- http://127.0.0.1:3000/api/saude || exit 1
# Ajusta o dono do volume e roda sem privilégios
CMD ["sh", "-c", "mkdir -p /data && chown -R node:node /data && exec su-exec node node servidor.js"]
