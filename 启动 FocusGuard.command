#!/bin/zsh
# 双击即可启动。自动寻找可用的 Node/npm（含 WorkBuddy 内置版本）。
cd "$(dirname "$0")" || exit 1

# 某些 IDE 的终端会带这个变量，会让 Electron 退化成普通 Node，必须清掉
unset ELECTRON_RUN_AS_NODE

NODE_BIN_DIR=$(ls -d "$HOME"/.workbuddy/binaries/node/versions/*/bin 2>/dev/null | tail -n 1)
if [ -n "$NODE_BIN_DIR" ]; then
  export PATH="$NODE_BIN_DIR:$PATH"
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "找不到 npm。请先安装 Node.js 18+：https://nodejs.org/"
  echo "或者把已有 Node 的 bin 目录加入 PATH 后重试。"
  read -r "?按回车关闭..."
  exit 1
fi

if [ ! -f node_modules/electron/path.txt ]; then
  echo "首次运行，正在安装依赖…"
  npm install --no-audit --no-fund || { echo "安装失败"; read -r "?按回车关闭..."; exit 1; }
fi

echo "正在启动 端坐小管家 FocusGuard…"
npm start
