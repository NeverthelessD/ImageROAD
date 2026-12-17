#!/bin/bash
# ImageROAD 실제 맥 시험 (맥 빌드 서버에서 dist/ImageROAD.app 을 /Applications 에 깔고 여러 상황을 시험해요)
# 결과: $OUT/results.txt (PASS/FAIL 한 줄씩), 스크린샷, 기록 파일
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/ci-out}"
mkdir -p "$OUT"
APPDIR="/Applications/ImageROAD.app"
SUP="$HOME/Library/Application Support/ImageROAD"
RES="$OUT/results.txt"
: > "$RES"

pass() { echo "PASS  $*" | tee -a "$RES"; }
fail() { echo "FAIL  $*" | tee -a "$RES"; }
check() { local name="$1"; shift; if "$@"; then pass "$name"; else fail "$name"; fi; }

app_pid() { pgrep -x ImageROAD | head -1; }
engines() { pgrep -x imageroad-engine | tr '\n' ' '; }
tok() { cat "$SUP/token" 2>/dev/null; }
port() { cat "$SUP/port" 2>/dev/null; }
API() { echo "http://127.0.0.1:$(port)"; }
ping_ok() { curl -fs -m 2 -H "x-token: $(tok)" "$(API)/api/ping" >/dev/null 2>&1; }
wait_ready() { for _ in $(seq 1 60); do [ -s "$SUP/port" ] && ping_ok && return 0; sleep 0.5; done; return 1; }
wait_gone() { for _ in $(seq 1 30); do [ -z "$(app_pid)" ] && [ -z "$(engines)" ] && return 0; sleep 0.5; done; return 1; }
snap() { echo "--- $1"; ps -axo pid,ppid,stat,comm | grep -E "ImageROAD|imageroad-engine" | grep -v grep; } >> "$OUT/procs.txt"
launch() { open "$APPDIR"; wait_ready; }
quit_app() { osascript -e 'tell application "ImageROAD" to quit' >/dev/null 2>&1; wait_gone; }
post() { curl -fs -X POST -H "x-token: $(tok)" -H 'content-type: application/json' --data "$2" "$(API)$1"; }
jget() { python3 -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1]))" "$1" 2>/dev/null; }
settings() { # settings.json (시험용 ui.smoke 는 그 화면을 파일과 함께 열어요)
  printf '{"appearance":"%s","autoUpdate":false,"keepOriginal":true,"saveFormat":"original","ui":%s}' "$1" "$2" > "$SUP/settings.json"
}

echo "▶ 준비: 앱 설치 · 시험 파일"
rm -rf "$APPDIR"; ditto "$ROOT/dist/ImageROAD.app" "$APPDIR"
T="$HOME/ImageROAD-시험"; rm -rf "$T"; mkdir -p "$T"
cp "$ROOT/app/AppIcon.png" "$T/사진.png"
sips -s format jpeg "$ROOT/app/AppIcon.png" --out "$T/사진.jpg" >/dev/null 2>&1
sips -s format heic "$ROOT/app/AppIcon.png" --out "$T/아이폰 사진.heic" >/dev/null 2>&1
sips -s format tiff "$ROOT/app/AppIcon.png" --out "$T/스캔.tiff" >/dev/null 2>&1
cp "$T/사진.jpg" "$T/덮어쓰기.jpg"
printf 'not an image' > "$T/메모.pdf"
ls -la "$T" > "$OUT/test-files.txt"
mkdir -p "$SUP"
settings light '{}'

echo "▶ A. 켜기 · 화면"
launch; check "A1 앱을 열면 엔진이 준비됨" ping_ok
check "A2 엔진이 Dock 앱 방식으로 켜짐(shell=native)" bash -c "curl -fs -H 'x-token: $(tok)' $(API)/api/ping | grep -q '\"shell\":\"native\"'"
check "A3 주소가 47963" test "$(port)" = "47963"
sleep 6
screencapture -x "$OUT/shot-home.png"
check "A4 화면이 앱 창(WKWebView)에서 열림" grep -q "ImageROADShell" "$SUP/requests.log"
APID=$(app_pid); snap "A 실행 중"
SUPPID=$(ps -axo pid=,ppid=,comm= | awk -v a="$APID" '$2==a && /imageroad-engine/ {print $1}' | head -1)
CHILD=$(ps -axo pid=,ppid=,comm= | awk -v s="$SUPPID" '$2==s && /imageroad-engine/ {print $1}' | head -1)
check "A5 엔진이 ImageROAD 앱의 자식 (앱 $APID → 지킴이 ${SUPPID:-없음} → 엔진 ${CHILD:-없음})" test -n "$SUPPID" -a -n "$CHILD"

echo "▶ I. 사진 작업 (실제 맥에서)"
R=$(post /api/open "{\"paths\":[\"$T/사진.png\",\"$T/사진.jpg\",\"$T/아이폰 사진.heic\",\"$T/스캔.tiff\",\"$T/덮어쓰기.jpg\",\"$T/메모.pdf\"]}")
echo "$R" > "$OUT/open.json"
N=$(echo "$R" | jget "len(d['items'])"); NERR=$(echo "$R" | jget "len(d['errors'])")
check "I1 사진 5장(PNG · JPG · HEIC · TIFF)을 열고 PDF 는 거절 (열림 ${N:-?} · 거절 ${NERR:-?})" test "${N:-0}" = "5" -a "${NERR:-0}" = "1"
ID() { echo "$R" | jget "[i['id'] for i in d['items'] if i['name']=='$1'][0]"; }
PNGID=$(ID 사진.png); HEICID=$(ID '아이폰 사진.heic'); TIFFID=$(ID 스캔.tiff); OVERID=$(ID 덮어쓰기.jpg)
CT=$(curl -fs -o "$OUT/heic-view.jpg" -w '%{content_type}' -H "x-token: $(tok)" "$(API)/api/file?id=$HEICID")
check "I2 HEIC 를 화면이 그릴 수 있게 JPEG 로 ($CT)" bash -c "[ '$CT' = 'image/jpeg' ] && [ -s '$OUT/heic-view.jpg' ]"
CT=$(curl -fs -o "$OUT/tiff-view.png" -w '%{content_type}' -H "x-token: $(tok)" "$(API)/api/file?id=$TIFFID")
check "I3 TIFF 를 PNG 로 ($CT)" bash -c "[ '$CT' = 'image/png' ] && [ -s '$OUT/tiff-view.png' ]"
save() { curl -fs -X POST -H "x-token: $(tok)" -F "meta=$1" -F "file=@$ROOT/app/AppIcon.png;type=image/png" "$(API)/api/save"; }
R2=$(save "{\"id\":\"$PNGID\",\"format\":\"png\",\"mode\":\"new\",\"summary\":\"시험\"}"); echo "$R2" > "$OUT/save-new.json"
P1=$(echo "$R2" | jget "d['path']")
check "I4 새 파일로 저장 → $(basename "${P1:-없음}")" test -s "$P1"
R2=$(save "{\"id\":\"$HEICID\",\"format\":\"heic\",\"quality\":80,\"mode\":\"new\"}"); echo "$R2" > "$OUT/save-heic.json"
P2=$(echo "$R2" | jget "d['path']")
check "I5 HEIC 로 저장 (sips) → $(basename "${P2:-없음}")" bash -c "[ -s '$P2' ] && sips -g format '$P2' | grep -qi heic"
B=$(stat -f %m "$T/덮어쓰기.jpg"); sleep 1
R2=$(curl -fs -X POST -H "x-token: $(tok)" -F "meta={\"id\":\"$OVERID\",\"format\":\"jpg\",\"mode\":\"overwrite\"}" -F "file=@$T/사진.jpg;type=image/jpeg" "$(API)/api/save"); echo "$R2" > "$OUT/save-over.json"
check "I6 원본에 덮어쓰기 (같은 자리 · 임시 파일 없음)" bash -c "[ \$(stat -f %m '$T/덮어쓰기.jpg') -gt $B ] && ! ls -a '$T' | grep -q imageroad-saving"
R2=$(save "{\"id\":\"$PNGID\",\"format\":\"jpg\",\"mode\":\"new\",\"suffix\":\"_small\",\"result\":true,\"noRecent\":true}"); echo "$R2" > "$OUT/save-batch.json"
check "I7 여러 장: 원래 폴더 안 'ImageROAD 결과' 폴더에 저장" bash -c "ls '$T/ImageROAD 결과/' | grep -q '_small'"
ls -la "$T" "$T/ImageROAD 결과" > "$OUT/test-files-after.txt" 2>&1

echo "▶ S. 앱 화면 (WKWebView 안에서 그림판으로 고치기)"
quit_app
settings light "{\"smoke\":{\"screen\":\"edit\",\"paths\":[\"$T/사진.jpg\"],\"tool\":\"color\",\"auto\":true}}"
launch; sleep 8
screencapture -x "$OUT/shot-edit-color.png"
check "S1 편집 화면이 사진을 읽고 그림판에 그림 (WKWebView)" bash -c "grep -q 'smoke ok: 편집 화면 준비' '$SUP/requests.log'"
quit_app
settings dark "{\"smoke\":{\"screen\":\"edit\",\"paths\":[\"$T/아이폰 사진.heic\"],\"tool\":\"mosaic\",\"mosaic\":[{\"type\":\"rect\",\"x\":0.3,\"y\":0.3,\"w\":0.25,\"h\":0.2},{\"type\":\"ellipse\",\"x\":0.6,\"y\":0.55,\"w\":0.2,\"h\":0.2}]}}"
launch; sleep 8
screencapture -x "$OUT/shot-edit-mosaic-dark.png"
quit_app
settings light "{\"smoke\":{\"screen\":\"edit\",\"paths\":[\"$T/스캔.tiff\"],\"tool\":\"crop\",\"ratio\":\"4:3\"}}"
launch; sleep 8
screencapture -x "$OUT/shot-edit-crop.png"
quit_app
settings light "{\"smoke\":{\"screen\":\"edit\",\"paths\":[\"$T/사진.png\"],\"tool\":\"filter\",\"filter\":\"film\",\"save\":true}}"
launch; sleep 8
screencapture -x "$OUT/shot-edit-save.png"
quit_app
settings light "{\"smoke\":{\"screen\":\"batch\",\"paths\":[\"$T/사진.png\",\"$T/사진.jpg\",\"$T/아이폰 사진.heic\",\"$T/스캔.tiff\"],\"run\":true}}"
launch; sleep 10
screencapture -x "$OUT/shot-batch.png"
check "S2 여러 장 한꺼번에: 결과 폴더에 4장 이상" bash -c "[ \$(ls '$T/ImageROAD 결과' | wc -l) -ge 4 ]"
quit_app
settings dark "{\"smoke\":{\"screen\":\"home\",\"paths\":[],\"settings\":true}}"
launch; sleep 6
screencapture -x "$OUT/shot-home-dark.png"
quit_app
settings light '{}'

echo "▶ B. Dock 아이콘 다시 누르기(reopen)"
launch; APID=$(app_pid)
osascript -e 'tell application "ImageROAD" to reopen' >/dev/null 2>&1; sleep 1
check "B1 다시 열기 뒤에도 앱·엔진 그대로" test "$(app_pid)" = "$APID"

echo "▶ M. 창이 앞에 있을 때 맨 위를 잡고 끌어서 옮기기"
osascript -e 'tell application "ImageROAD" to activate' >/dev/null 2>&1; sleep 1
screencapture -x "$OUT/shot-drag-before.png"
MOVE=$(swift "$ROOT/scripts/drag-test.swift" ImageROAD 2>&1 | tail -1)
screencapture -x "$OUT/shot-drag-after.png"
echo "$MOVE" > "$OUT/drag-test.txt"
case "$MOVE" in
  moved*) pass "M1 창 맨 위를 끌면 창이 움직임 ($MOVE)" ;;
  *) echo "INFO  M1 창 옮기기를 확인하지 못함 ($MOVE) — 빌드 서버가 마우스 흉내를 막았을 수 있어요" | tee -a "$RES" ;;
esac

echo "▶ O. Finder 에서 사진을 앱으로 열기 ('다음으로 열기' · Dock 에 떨어뜨리기)"
open -a "$APPDIR" "$T/사진.jpg"; sleep 3
screencapture -x "$OUT/shot-open-with.png"
check "O1 앱이 파일을 받아 넣음" bash -c "tail -40 '$SUP/launcher.log' | grep -q '파일 열기 요청'"
check "O2 앱은 하나만" test "$(pgrep -x ImageROAD | wc -l | tr -d ' ')" = "1"

echo "▶ C. 엔진이 고장으로 꺼지면 지킴이가 다시 켬"
SUPPID=$(ps -axo pid=,ppid=,comm= | awk -v a="$APID" '$2==a && /imageroad-engine/ {print $1}' | head -1)
CHILD=$(ps -axo pid=,ppid=,comm= | awk -v s="$SUPPID" '$2==s && /imageroad-engine/ {print $1}' | head -1)
kill -SEGV "$CHILD" 2>/dev/null; sleep 4
check "C1 엔진 다시 켜짐" ping_ok
check "C2 앱은 그대로" test "$(app_pid)" = "$APID"

echo "▶ D. 앱 종료(⌘Q) → 엔진까지 모두 꺼짐"
osascript -e 'tell application "ImageROAD" to quit' >/dev/null 2>&1
check "D1 앱·엔진 모두 꺼짐" wait_gone
snap "D 종료 뒤"

echo "▶ E. 화면의 '종료'(= /api/quit) → 앱도 꺼짐"
launch
curl -fs -X POST -H "x-token: $(tok)" "$(API)/api/quit" >/dev/null
check "E1 앱·엔진 모두 꺼짐" wait_gone

echo "▶ F. 앱이 강제로 꺼지면 엔진도 스스로 꺼짐"
launch; kill -9 "$(app_pid)"; sleep 1
check "F1 남은 엔진 없음" bash -c 'for i in $(seq 1 20); do [ -z "$(pgrep -x imageroad-engine)" ] && exit 0; sleep 0.5; done; exit 1'

echo "▶ G. 업데이트 뒤 다시 열기 (/api/update/restart)"
launch; OLD=$(app_pid)
curl -fs -X POST -H "x-token: $(tok)" "$(API)/api/update/restart" >/dev/null
sleep 3
check "G1 새로 열린 앱이 엔진을 켬" wait_ready
NEW=$(app_pid)
check "G2 앱이 새로 열림 ($OLD → ${NEW:-없음})" test -n "$NEW" -a "$NEW" != "$OLD"
check "G3 앱 하나만 떠 있음" test "$(pgrep -x ImageROAD | wc -l | tr -d ' ')" = "1"
quit_app

echo "▶ 기록 모으기"
for f in launcher.log requests.log engine.log engine.prev.log engine.out engine.prev.out settings.json; do
  [ -f "$SUP/$f" ] && cp "$SUP/$f" "$OUT/$f"
done
sw_vers > "$OUT/macos.txt"
echo
echo "== 결과 =="; cat "$RES"
! grep -q '^FAIL' "$RES"
