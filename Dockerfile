FROM node:20-alpine
WORKDIR /app
# No npm dependencies: the server uses only Node's standard library.
COPY package.json ./
COPY server.js ./
COPY src ./src
COPY data ./data
COPY public ./public
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "server.js"]
