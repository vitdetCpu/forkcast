# Prebaked sandbox for LOCAL_SANDBOX=1: everything spike.mjs SETUP installs, done once.
# Build: docker build -t forkcast-sandbox forkcast/sandbox
FROM node:20-bookworm

RUN useradd -m -d /home/user -s /bin/bash user && chmod 1777 /tmp
USER user
WORKDIR /home/user
ENV PATH="/home/user/.npm-global/bin:/home/user/.local/bin:/home/user/bin:/home/user/.entire/bin:${PATH}"

RUN mkdir -p /home/user/.npm-global \
 && npm config set prefix /home/user/.npm-global \
 && npm i -g @anthropic-ai/claude-code snyk \
 && (curl -fsSL https://entire.io/install.sh | bash || echo "WARN entire install failed") \
 && git config --global user.email forkcast@example.com \
 && git config --global user.name Forkcast \
 && claude --version && snyk --version && (command -v entire || true)
