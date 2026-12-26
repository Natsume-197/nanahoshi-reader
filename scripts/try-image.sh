#!/bin/sh
# Starts the web's image without privileges and asks it for what a visit needs.
#   sh scripts/try-image.sh <image>
set -eu
id=$(docker run -d --read-only --cap-drop ALL --security-opt no-new-privileges \
	--memory 64m -p 127.0.0.1::8080 "$1")
trap 'docker rm -f "$id" >/dev/null' EXIT
fail() {
	echo "FAIL $1"
	docker logs "$id" 2>&1 | tail -20
	exit 1
}

for _ in 1 2 3 4 5 6 7 8 9 10; do
	at="http://$(docker port "$id" 8080 2>/dev/null | head -n 1)"
	curl -fsS -o /dev/null "$at/" 2>/dev/null && break
	sleep 1
done
curl -fsS -o /dev/null "$at/" || fail "it does not answer"

# <path> <status> <what its Cache-Control starts with>
answers() {
	got=$(curl -sS -o /dev/null -w '%{http_code} %header{cache-control}' "$at$1")
	case "$got" in
	"$2 $3"*) echo "ok   $1  $got" ;;
	*) fail "$1: $got, not $2 $3" ;;
	esac
}
script=$(curl -fsS "$at/" | grep -o '/assets/[^"]*\.js' | head -n 1)
answers / 200 no-cache
answers /service-worker.js 200 no-cache
answers "$script" 200 "public, max-age=31536000"
answers /models/quartznet15x5-ja.model.int8.onnx 200 "public, max-age=2592000"
answers /assets/not-there.js 404 no-cache
