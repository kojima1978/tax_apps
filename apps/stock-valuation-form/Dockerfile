# syntax=docker/dockerfile:1

# =============================================================================
# 取引相場のない株式の評価明細書 — Vite フロントエンド + Hono/Prisma バックエンド
#
# dev    : Vite(3014) と API サーバ(3114) を並走させる。API だけ Vite がプロキシする。
# runner : ビルド済みの dist と API を Node が 3014 でまとめて配信する。
#          （以前は nginx で静的配信していたが、API を同居させるため Node に寄せた）
# =============================================================================

ARG NODE_VERSION=22
ARG APP_PORT=3014

# =============================================================================
# 依存関係 + Prisma Client 生成
# =============================================================================
FROM node:${NODE_VERSION}-alpine AS deps
RUN apk upgrade --no-cache && apk add --no-cache libc6-compat
WORKDIR /app
# 依存はロックファイルの版で入れる（npm ci）。2026-12-16 に上流が未公開の版へ
# 依存する版（@babel/core 7.29.20 → @babel/helpers ^7.29.20）を出し、lock の
# 無かったこのアプリはビルドも CI もその版を取りに行って落ちた。
# lock の作り直しはルートの README「npm ci の lockfile エラー」の手順で。
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=npm-stock-valuation-form,target=/root/.npm \
    npm ci && \
    # npm ci はロックファイルの os/cpu だけで絞り込む。lockfileVersion 3 には
    # libc フィールドが無く（npm 10.9 でも書き出さない）、musl 用と glibc 用の
    # ネイティブバイナリが両方入る。Alpine(musl) では glibc 用は使われないので消す。
    # 同じ RUN 層で消さないとイメージは縮まない。どれも devDependencies 側なので
    # 本番（--omit=dev）には最初から入らない。
    rm -rf node_modules/@rollup/rollup-linux-x64-gnu \
           node_modules/lightningcss-linux-x64-gnu \
           node_modules/@tailwindcss/oxide-linux-x64-gnu \
           node_modules/@napi-rs/canvas-linux-x64-gnu
COPY prisma ./prisma
RUN npx prisma generate

# =============================================================================
# 開発
# =============================================================================
FROM deps AS dev
ARG APP_PORT
ENV NODE_ENV=development TZ=Asia/Tokyo PORT=3114
# COPY の --chown は層を増やさないので、丸ごと node 所有で持ち込む。
COPY --chown=node:node . .
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

# dev サーバも非 root で動かす。node_modules を `chown -R` しないのは
# ツリーがもう1層まるごとコピーされるため。Vite が .vite を作れるように
# ディレクトリのパーミッションだけ渡す。
#
# 書き込み可の bind mount（./output と ./prisma/industry-data）は Windows 側の
# 実体が 0777 で見えるので uid1000 でも書ける。ただし**過去に root で動いていた
# 頃にコンテナ内から作られたディレクトリ**（output/industry-export など）は
# 0:0 の 0755 で残るため、一度だけ `docker compose exec -u 0 <svc> chown -R 1000:1000 /app/output`
# が要る。
RUN chown node:node /app /app/node_modules
USER node

EXPOSE ${APP_PORT}
ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["npm", "run", "dev:all"]

# =============================================================================
# ビルド（フロント + サーバ）
# =============================================================================
FROM deps AS builder
ARG NODE_OPTIONS="--max-old-space-size=4096"
ENV NODE_ENV=production NODE_OPTIONS=${NODE_OPTIONS}
COPY . .
RUN --mount=type=cache,id=vite-stock-valuation-form,target=/app/node_modules/.vite \
    npm run build && npm run build:server

# =============================================================================
# 本番（Node が API と静的ファイルの両方を配信）
# =============================================================================
FROM node:${NODE_VERSION}-alpine AS runner
ARG APP_PORT

RUN apk upgrade --no-cache && \
    apk add --no-cache libc6-compat tzdata && \
    cp /usr/share/zoneinfo/Asia/Tokyo /etc/localtime && \
    echo "Asia/Tokyo" > /etc/timezone

ENV NODE_ENV=production TZ=Asia/Tokyo PORT=${APP_PORT}
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=npm-stock-valuation-form-prod,target=/root/.npm \
    npm ci --omit=dev
COPY prisma ./prisma
RUN npx prisma generate

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
# 初回取込のもとになる公表データ。Phase 2 でフロントが API 駆動になっても
# seed の入力としてサーバ側が読み続ける。
COPY src/data ./src/data
# 業種目データの書き出し・読み込みCLI（npm run industry:export / industry:import）。
# 本番でこそ使うので runner にも入れる。
COPY scripts ./scripts
COPY docker-entrypoint.sh ./
# Keep the Linux entrypoint executable even when the build context comes from
# a Windows checkout whose Git settings converted line endings to CRLF.
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

# 本番も非 root。/app 配下へは実行中に何も書かないので chown は要らない
# （書き込み先は compose の bind mount 2つ、./output と ./prisma/industry-data
# だけ。どちらも Windows 側の実体が 0777 で見えるので uid1000 で書ける）。
# entrypoint の prisma は npx ではなく node_modules を直接叩くため、
# $HOME/.npm を用意する必要もない。
USER node

EXPOSE ${APP_PORT}
ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["node", "dist-server/index.js"]
