#!/bin/bash
# 개발 앱(target/debug/chat-viewer)과 그 화면 처리 프로세스(WebKit WebContent)의 CPU·메모리를 N초마다 기록한다.
# 사용: scripts/monitor-app.sh [간격초=2] [로그파일=/tmp/chat-viewer-monitor.log]   (Ctrl-C 로 종료)
# 앱이 멈춘 것처럼 보일 때 WebContent CPU 가 100% 근처로 붙어 있는지, 메모리가 계속 느는지 본다.
INT=${1:-2}; LOG=${2:-/tmp/chat-viewer-monitor.log}
echo "# time | app_cpu app_rss_MB | webcontent_cpu webcontent_rss_MB (pid) | net_cpu" >> "$LOG"
while true; do
  APP=$(pgrep -x chat-viewer | head -1)
  if [ -n "$APP" ]; then
    A=$(ps -o %cpu=,rss= -p "$APP" | awk '{printf "%s %d", $1, $2/1024}')
    # 앱 바로 뒤에 뜬 WebContent 중 CPU 가 가장 높은 것
    W=$(ps -axo pid=,%cpu=,rss=,comm= | awk -v app="$APP" '/WebKit.WebContent/ && $1>app {print $1,$2,int($3/1024)}' | sort -k2 -nr | head -1)
    echo "$(date +%H:%M:%S) | $A | $(echo "$W" | awk '{printf "%s %s (%s)", $2,$3,$1}')" >> "$LOG"
  else
    echo "$(date +%H:%M:%S) | app not running" >> "$LOG"
  fi
  sleep "$INT"
done
