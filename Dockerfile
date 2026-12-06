# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /build
COPY skills/klong-image skills/klong-image
RUN cd skills/klong-image/web && npm ci && npm run build

FROM nginx:1.27-alpine
COPY --from=builder /build/skills/klong-image/assets/prompt-studio /usr/share/nginx/html
RUN printf 'server {\n\
    listen 80;\n\
    listen [::]:80;\n\
    server_name _;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
\n\
    resolver 1.1.1.1 8.8.8.8 valid=300s ipv6=off;\n\
\n\
    gzip on;\n\
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;\n\
\n\
    location = /api/klong-pricing {\n\
        proxy_pass https://api.klong.lat/api/pricing;\n\
        proxy_ssl_server_name on;\n\
        proxy_set_header Host api.klong.lat;\n\
        proxy_set_header Accept "application/json";\n\
        proxy_hide_header Set-Cookie;\n\
        proxy_read_timeout 20s;\n\
    }\n\
\n\
    location /assets/ {\n\
        expires 30d;\n\
        add_header Cache-Control "public, immutable" always;\n\
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n\
        add_header X-Content-Type-Options "nosniff" always;\n\
        add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n\
    }\n\
\n\
    location / {\n\
        add_header Cache-Control "no-cache" always;\n\
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n\
        add_header X-Content-Type-Options "nosniff" always;\n\
        add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
