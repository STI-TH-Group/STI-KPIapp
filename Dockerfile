FROM node:24-slim
ENV NODE_ENV=production TZ=Asia/Bangkok
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit && npm cache clean --force
COPY src ./src
COPY scripts ./scripts
COPY db ./db
COPY public ./public
USER node
EXPOSE 3000 3443
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.js"]
