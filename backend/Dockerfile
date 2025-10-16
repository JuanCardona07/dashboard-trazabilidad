FROM node:20-bullseye-slim

ARG OMIT_DEV_DEPS=true

ENV NODE_ENV=production
ENV TZ=America/Bogota

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
    gosu \
    ntpdate \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libatspi2.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libexpat1 \
    libfontconfig1 \
    libgbm1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxrandr2 \
    libxshmfence1 \
    libxss1 \
    libxtst6 \
    xdg-utils \
    wget \
    chromium \
    tini \
    && ntpdate -b pool.ntp.org \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN chown -R node:node /app

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

RUN npm i -g npm@11.6.0

USER node

COPY --chown=node:node package*.json ./
RUN npm ci --include=dev && npm cache clean --force

COPY --chown=node:node prisma ./prisma
RUN npx prisma generate

COPY --chown=node:node . .

RUN if [ "$OMIT_DEV_DEPS" = "true" ]; then npm prune --omit=dev; fi

USER root
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.sh \
    && chmod +x /usr/local/bin/entrypoint.sh
USER node

ENV PORT=5000
EXPOSE 5000

ENTRYPOINT ["/usr/bin/tini","--","/usr/local/bin/entrypoint.sh"]
