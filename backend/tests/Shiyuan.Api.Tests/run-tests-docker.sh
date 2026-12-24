#!/usr/bin/env bash
set -euo pipefail
cd /root/shiyuan-user

docker build -f backend/tests/Shiyuan.Api.Tests/Dockerfile -t shiyuan-api-tests:latest .
docker run --rm --network shiyuan-net shiyuan-api-tests:latest "$@"
