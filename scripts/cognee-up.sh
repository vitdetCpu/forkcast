#!/usr/bin/env bash
# Start the Cognee API on localhost:8000 (LLM + embeddings through AIsa's free models) and the
# Cognee MCP server on localhost:8001/mcp in API mode, sharing the same knowledge graph.
# Memory lives in the docker volume forkcast_cognee_storage, so it survives restarts.
# Usage (from forkcast/): ./scripts/cognee-up.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export LLM_API_KEY="$(grep '^AISA_API_KEY=' .env | cut -d= -f2-)"
export EMBEDDING_API_KEY="$LLM_API_KEY"
[ -n "$LLM_API_KEY" ] || { echo "AISA_API_KEY missing in .env"; exit 1; }

docker network create forkcast-net >/dev/null 2>&1 || true
docker rm -f forkcast-cognee forkcast-cognee-mcp >/dev/null 2>&1 || true
docker run -d --name forkcast-cognee --restart unless-stopped --network forkcast-net -p 127.0.0.1:8000:8000 \
  -e LLM_API_KEY -e EMBEDDING_API_KEY \
  -e LLM_PROVIDER=custom -e LLM_MODEL=openai/qwen3.7-flash -e LLM_ENDPOINT=https://api.aisa.one/v1 \
  -e EMBEDDING_PROVIDER=openai_compatible -e EMBEDDING_MODEL=jina-embeddings-v3 \
  -e EMBEDDING_ENDPOINT=https://api.aisa.one/v1 -e EMBEDDING_DIMENSIONS=1024 \
  -e ENABLE_BACKEND_ACCESS_CONTROL=false \
  -v forkcast_cognee_storage:/cognee-storage \
  cognee/cognee:main >/dev/null

docker run -d --name forkcast-cognee-mcp --restart unless-stopped --network forkcast-net -p 127.0.0.1:8001:8000 \
  -e TRANSPORT_MODE=http -e API_URL=http://forkcast-cognee:8000 \
  cognee/cognee-mcp:main >/dev/null

for _ in $(seq 1 40); do
  if curl -sf localhost:8000/health >/dev/null && curl -sf localhost:8001/health >/dev/null; then
    echo "cognee ready: API http://localhost:8000, MCP http://localhost:8001/mcp"; exit 0
  fi
  sleep 3
done
echo "cognee did not become healthy; see: docker logs forkcast-cognee / forkcast-cognee-mcp"; exit 1
