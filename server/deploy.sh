#!/bin/bash
# christmas-tree 部署脚本。
# 由 SSH 强制命令调用（见 /root/.ssh/authorized_keys 里带 command="..." 的那一行）：
# GitHub Actions 把一个 tar.gz（顶层是 dist/ 与 server/）从 stdin 传进来，
# 无论对方请求执行什么命令，实际都只会跑这个脚本，所以这把密钥只能用来部署。
set -euo pipefail
umask 022

WEB=/var/www/christmas-tree
BASE=/opt/christmas-tree
APP=$BASE/app
# 相对 $APP 的路径：tar 包里 server/ 解开后直接就是 $APP 的内容
UNIT_SRC=christmas-tree-api.service
UNIT_DST=/etc/systemd/system/christmas-tree-api.service

WORK=$(mktemp -d /tmp/christmas-tree-deploy.XXXXXX)
trap 'rm -rf "$WORK"' EXIT

cat > "$WORK/pkg.tgz"
tar tzf "$WORK/pkg.tgz" > "$WORK/list.txt"

# 只接受 dist/ 与 server/ 下的普通相对路径，挡掉绝对路径和 ../ 这类路径穿越
if grep -v -E '^(dist|server)(/[A-Za-z0-9._-]+)*/?$' "$WORK/list.txt" | grep -q .; then
  echo "[deploy] rejected: unexpected paths in archive" >&2
  exit 1
fi

mkdir "$WORK/x"
tar xzf "$WORK/pkg.tgz" -C "$WORK/x" --no-same-owner --no-same-permissions
[ -f "$WORK/x/dist/index.html" ] || { echo "[deploy] rejected: dist/index.html missing" >&2; exit 1; }

# 1) 静态页：先放到新目录，再整目录换过去
if [ -d "$WEB" ]; then rm -rf "$WEB.old"; mv "$WEB" "$WEB.old"; fi
mv "$WORK/x/dist" "$WEB"
chown -R root:root "$WEB"
chmod -R a+rX "$WEB"
rm -rf "$WEB.old"
echo "[deploy] web -> $WEB"

# 2) 服务代码：有变化才换、才重启
changed=0
if [ -d "$WORK/x/server" ]; then
  if [ ! -d "$APP" ] || ! diff -rq "$WORK/x/server" "$APP" >/dev/null 2>&1; then
    rm -rf "$APP.new"
    cp -r "$WORK/x/server" "$APP.new"
    chown -R root:root "$APP.new"
    chmod -R a+rX "$APP.new"
    [ -d "$APP" ] && mv "$APP" "$APP.old"
    mv "$APP.new" "$APP"
    rm -rf "$APP.old"
    changed=1
  fi
  # systemd 单元有变化就同步并 reload
  if [ -f "$APP/$UNIT_SRC" ] && ! cmp -s "$APP/$UNIT_SRC" "$UNIT_DST"; then
    cp "$APP/$UNIT_SRC" "$UNIT_DST"
    systemctl daemon-reload
    changed=1
  fi
  # 部署脚本自身有变化也同步（用 mv 替换，正在运行的旧脚本不受影响）
  if [ -f "$APP/deploy.sh" ] && ! cmp -s "$APP/deploy.sh" "$BASE/deploy.sh"; then
    cp "$APP/deploy.sh" "$BASE/deploy.sh.new"
    chown root:root "$BASE/deploy.sh.new"
    chmod 755 "$BASE/deploy.sh.new"
    mv "$BASE/deploy.sh.new" "$BASE/deploy.sh"
  fi
fi

if [ "$changed" = 1 ]; then
  systemctl restart christmas-tree-api
  sleep 1
  systemctl is-active --quiet christmas-tree-api || { echo "[deploy] api failed to start" >&2; journalctl -u christmas-tree-api -n 20 --no-pager >&2; exit 1; }
  echo "[deploy] api restarted"
else
  echo "[deploy] api unchanged"
fi

echo "[deploy] ok"
