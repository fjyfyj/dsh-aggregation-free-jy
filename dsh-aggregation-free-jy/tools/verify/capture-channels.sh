#!/usr/bin/env bash
# 隔离环境启一次网关，抓 /dsh/channels 输出与耗时。
# 用法：capture-channels.sh <plug-current|plug-serial> <输出json> <标签>
set -uo pipefail
TARGET="$1"; OUT="$2"; LABEL="$3"
PROF=/tmp/chtest/profiles/web
PORT=18326
HOME_DIR=/tmp/chtest

# 切软链到指定版本
if [ "$TARGET" = "plug-serial" ]; then
  rm -rf "$PROF/node_modules/dsh-providers-jy"
  cp -a /tmp/chtest/plug-serial "$PROF/node_modules/dsh-providers-jy"
else
  rm -rf "$PROF/node_modules/dsh-providers-jy"
  cp -a /tmp/chtest/plug-current "$PROF/node_modules/dsh-providers-jy"
fi

# 停旧实例
pkill -f "dsh.*--profile web.*--port 18080" 2>/dev/null || true
sleep 2
cd "$HOME_DIR"
DSH_HOME="$HOME_DIR" DSH_OPENAI_GATEWAY_PORT="$PORT" setsid dsh --profile web --no-open --port 18080 > "$HOME_DIR/boot-$LABEL.log" 2>&1 &
echo $! > "$HOME_DIR/boot.pid"

# 等网关起来
for i in $(seq 1 90); do
  curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/ui" && break
  sleep 1
done

KEY=$(cat "$HOME_DIR/openai-gateway/api-key" 2>/dev/null | head -1)
if [ -z "$KEY" ]; then echo "NO_KEY"; tail -5 "$HOME_DIR/boot-$LABEL.log"; exit 2; fi

# 预热 2 次，再抓 5 次耗时（最后一次正文写到 OUT）
for i in 1 2; do curl -s -o /dev/null -H "X-Device-Key: $KEY" "http://127.0.0.1:$PORT/dsh/channels"; done
echo "[$LABEL] channels 5 次耗时:"
for i in 1 2 3 4 5; do
  curl -s -o "$OUT" -w "%{time_total}" -H "X-Device-Key: $KEY" "http://127.0.0.1:$PORT/dsh/channels"
  echo " s"
done

pkill -f "dsh.*--profile web.*--port 18080" 2>/dev/null || true
cp "$OUT" "$OUT.done"
echo "[$LABEL] 输出已存 $OUT ($(wc -c < "$OUT") 字节)"
