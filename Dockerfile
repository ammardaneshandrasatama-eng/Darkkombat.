FROM node:20-alpine
WORKDIR /app
COPY server/ ./server/
COPY public/ ./public/
ENV PORT=8787 DATA_FILE=/data/data.json
VOLUME /data
EXPOSE 8787
CMD ["node","server/server.js"]
