# syntax=docker/dockerfile:1

# ============================================
# Tax Apps Portal - Dockerfile
# Next.js 静的エクスポート → nginx で配信
# ============================================

# --- Build ---
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package*.json ./
RUN --mount=type=cache,id=npm-portal,target=/root/.npm npm ci && \
    # npm ci はロックファイルの os/cpu だけで絞り込む。lockfileVersion 3 には
    # libc フィールドが無く（npm 10.9 でも書き出さない）、musl 用と glibc 用の
    # ネイティブバイナリが両方入る。Alpine(musl) では glibc 用は使われないので消す。
    # 同じ RUN 層で消さないとイメージは縮まない。
    rm -rf node_modules/@next/swc-linux-x64-gnu \
           node_modules/@img/sharp-libvips-linux-x64 \
           node_modules/@img/sharp-linux-x64 \
           node_modules/@tailwindcss/oxide-linux-x64-gnu \
           node_modules/lightningcss-linux-x64-gnu \
           node_modules/@unrs/resolver-binding-linux-x64-gnu
COPY --link . .
RUN --mount=type=cache,id=next-portal,target=/app/.next/cache \
    npm run build

# --- Production ---
FROM nginx:1.27-alpine AS runner

LABEL org.opencontainers.image.title="Tax Apps Portal" \
      org.opencontainers.image.description="税理士業務支援アプリ ポータルサイト" \
      org.opencontainers.image.vendor="税理士法人マスエージェント" \
      org.opencontainers.image.licenses="Private" \
      org.opencontainers.image.source="https://github.com/kojima1978/tax_apps"

# セキュリティ更新 + タイムゾーン + デフォルトconf削除 + 非rootユーザー準備
RUN apk upgrade --no-cache && \
    apk add --no-cache tzdata && \
    cp /usr/share/zoneinfo/Asia/Tokyo /etc/localtime && \
    echo "Asia/Tokyo" > /etc/timezone && \
    apk del tzdata && \
    rm /etc/nginx/conf.d/default.conf && \
    sed -i '/^user/d' /etc/nginx/nginx.conf && \
    chown -R nginx:nginx /var/cache/nginx /var/log/nginx && \
    touch /run/nginx.pid && chown nginx:nginx /run/nginx.pid

COPY <<'EOF' /etc/nginx/conf.d/portal.conf
server {
    listen 3000;
    server_name _;
    root /usr/share/nginx/html;

    server_tokens off;
    access_log off;

    location = /health {
        default_type text/plain;
        add_header Cache-Control "no-store" always;
        return 200 'OK';
    }

    # 指定が無いとブラウザが古い一覧を使い回し、足したアプリのリンクが出ない
    location / {
        add_header Cache-Control "no-cache";
        try_files $uri $uri.html $uri/ /index.html;
    }

    location /_next/static/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    error_page 404 /404.html;
}
EOF

COPY --from=builder --link /app/out /usr/share/nginx/html

USER nginx

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://127.0.0.1:3000/health || exit 1

# グレースフルシャットダウン（NginxはSIGQUITで graceful stop）
STOPSIGNAL SIGQUIT

CMD ["nginx", "-g", "daemon off;"]
