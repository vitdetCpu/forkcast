#!/usr/bin/env bash
# Start the Cognee API on localhost:8000 with LLM + embeddings through AIsa's free models.
# Memory lives in the docker volume forkcast_cognee_storage, so it survives restarts.
# Usage (from forkcast/): ./scripts/cognee-up.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export LLM_API_KEY="$(grep '^AISA_API_KEY=' .env | cut -d= -f2-)"
export EMBEDDING_API_KEY="$LLM_API_KEY"
[ -n "$LLM_API_KEY" ] || { echo "AISA_API_KEY missing in .env"; exit 1; }

docker rm -f forkcast-cognee >/dev/null 2>&1 || true
docker run -d --name forkcast-cognee --restart unless-stopped -p 127.0.0.1:8000:8000 \
  -e LLM_API_KEY -e EMBEDDING_API_KEY \
  -e LLM_PROVIDER=custom -e LLM_MODEL=openai/qwen3.7-flash -e LLM_ENDPOINT=https://api.aisa.one/v1 \
  -e EMBEDDING_PROVIDER=openai_compatible -e EMBEDDING_MODEL=jina-embeddings-v3 \
  -e EMBEDDING_ENDPOINT=https://api.aisa.one/v1 -e EMBEDDING_DIMENSIONS=1024 \
  -e ENABLE_BACKEND_ACCESS_CONTROL=false \
  -v forkcast_cognee_storage:/cognee-storage \
  cognee/cognee:main >/dev/null

for _ in $(seq 1 40); do
  curl -sf localhost:8000/health >/dev/null && { echo "cognee ready on http://localhost:8000"; exit 0; }
  sleep 3
done
echo "cognee did not become healthy; see: docker logs forkcast-cognee"; exit 1
