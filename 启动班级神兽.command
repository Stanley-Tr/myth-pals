#!/usr/bin/env bash
set -euo pipefail

# 切换到脚本所在项目目录
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

PORT="${MYTH_PALS_PORT:-4173}"
HOST="${MYTH_PALS_HOST:-127.0.0.1}"
BASE_URL="http://${HOST}:${PORT}"
HEALTH_URL="${BASE_URL}/api/health"
LOG_FILE="${TMPDIR:-/tmp}/myth-pals-${PORT}.log"

pause_before_exit() {
  echo ""
  read -r -p "按回车键关闭窗口..." _ || true
}

# 检查 Node.js 是否已安装且版本可用
if ! command -v node >/dev/null 2>&1; then
  echo "=========================================="
  echo "未检测到 Node.js 运行环境"
  echo "=========================================="
  echo "请先在 Mac 上安装 Node.js（推荐 20 或以上版本）："
  echo "1. 打开 https://nodejs.org 下载 macOS LTS 安装包并完成安装；"
  echo "2. 或在终端执行：brew install node"
  echo "安装完成后，再次双击「启动班级神兽.command」即可。"
  pause_before_exit
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "=========================================="
  echo "当前 Node.js 版本过低（检测到 v$(node -v 2>/dev/null || echo 未知)）"
  echo "=========================================="
  echo "请升级至 Node.js 20 或以上版本后重试。"
  pause_before_exit
  exit 1
fi

is_server_healthy() {
  node -e "
    fetch('${HEALTH_URL}')
      .then((r) => r.ok ? r.json() : null)
      .then((d) => process.exit(d && d.ok && d.app === 'myth-pals' ? 0 : 1))
      .catch(() => process.exit(1));
  " >/dev/null 2>&1
}

if is_server_healthy; then
  echo "检测到「班级神兽电子宠物」服务已在 ${BASE_URL} 运行，正在直接打开页面..."
else
  echo "正在启动「班级神兽电子宠物」本地服务 (${BASE_URL})..."
  MYTH_PALS_PORT="$PORT" MYTH_PALS_HOST="$HOST" nohup node "$SCRIPT_DIR/src/cli.js" >"$LOG_FILE" 2>&1 &

  READY=0
  for _ in $(seq 1 25); do
    if is_server_healthy; then
      READY=1
      break
    fi
    sleep 0.2
  done

  if [ "$READY" -ne 1 ]; then
    echo "=========================================="
    echo "本地服务启动未能就绪（端口 ${PORT} 可能被其他程序占用）"
    echo "=========================================="
    echo "请查看日志：${LOG_FILE}"
    pause_before_exit
    exit 1
  fi
fi

if command -v open >/dev/null 2>&1; then
  open "$BASE_URL"
else
  echo "请在浏览器中打开：${BASE_URL}"
fi

echo "「班级神兽电子宠物」已就绪：${BASE_URL}"
echo "数据文件保存在：${SCRIPT_DIR}/data/pets.json"
