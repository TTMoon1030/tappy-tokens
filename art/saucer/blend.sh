#!/usr/bin/env bash
# 排隊用 Blender：同時最多兩個，電腦才不會卡住。用法：bash blend.sh <腳本.py> <參數…>
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"; [ -x "$B" ] || B=blender
here="$(cd "$(dirname "$0")" && pwd)"; script="$1"; shift; [ -f "$here/$script" ] && script="$here/$script"
while :; do for n in 1 2; do lock="${TMPDIR:-/tmp}/saucer-blender-$n"
  # 超過 15 分鐘的鎖當作上一個當掉了。
  [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +15 2>/dev/null)" ] && rmdir "$lock" 2>/dev/null
  if mkdir "$lock" 2>/dev/null; then
    # 還在跑的時候每分鐘碰一下鎖，拍很久的片才不會被當成當掉。
    (while sleep 60; do touch "$lock" 2>/dev/null || exit; done) & beat=$!
    trap 'kill $beat 2>/dev/null; rmdir "$lock" 2>/dev/null' EXIT
    "$B" -b --factory-startup --python-exit-code 1 -P "$script" -- "$@" 2>&1 | grep -E "SAVED|Error|error:|Traceback|File \"|line [0-9]" | grep -v HIPEW; exit "${PIPESTATUS[0]}"; fi; done; sleep 2; done
