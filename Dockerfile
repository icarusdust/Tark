# test deploy (railway etc). one container: api + built client + chromium for pdfs
FROM node:22-bookworm-slim

WORKDIR /app
# prisma picks its engine by the openssl it finds at install time - slim has none, so it guesses wrong
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# deps first so code changes don't redo the install
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY client/package.json client/
COPY server/prisma server/prisma
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi \
 && npx playwright install --with-deps chromium \
 && rm -rf /root/.npm /var/lib/apt/lists/*

COPY . .
RUN npm run build && touch server/.env

ENV NODE_ENV=production \
    PORT=8080 \
    RENDER_URL=http://localhost:8080 \
    NODE_OPTIONS=--max-old-space-size=256
EXPOSE 8080

# migrations run on every start, they're a no-op when nothing changed
CMD ["sh", "-c", "npm run deploy -w server && npm start"]
