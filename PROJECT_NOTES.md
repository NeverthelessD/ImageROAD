이 파일을 읽은 Claude는 작업이 끝날 때마다 이 파일을 업데이트할 것

# ImageROAD — 프로젝트 노트

맥(Apple silicon)용 간단한 이미지 편집 앱. ROAD 앱 가족(PaperROAD · DayROAD …)과 같은 구조로 만든다.
작업 규칙은 road-mac-app 스킬(+ app-visual-design · apple-glass-motion)을 따른다.

## 진행 상황
- [x] 0. 이름 정하기 — 2026-12-17 사용자 "ImageROAD"
- [~] 1. 디자인 시안 (Design 캔버스 'ImageROAD 디자인 시안', https://claude.ai/artifact/37PxtDX4Wx4r7CLnZqLR28)
      · 2026-12-17 v1: 방향 3개 — A 암실(기능형) · B 라이트테이블(따뜻한 미니멀) · C 밀착 인화(작업 기록)
      · 2026-12-17 v2: 사용자 선택 "B 분위기 + C 작업 기록, 글꼴 고운돋움" + 모자이크 3가지 고르기 + 자동 보정 → 'B + C' 줄
      · 2026-12-17 v3: 사용자 "모든 글자 고운돋움, 방향성 좋아" → 나머지 화면(처음 · 여러 장 · 자르기·돌리기 · 크기 · 필터 · 저장 · 설정·업데이트) 추가
      · 2026-12-17 v4: 사용자 "아이콘은?" → 앱 아이콘 후보 3개(1 인화 한 장 · 2 사진 속 길 · 3 모자이크 모서리), 라이트 · 다크 · 64/32/16 크기
      · 2026-12-17 **확정**: 사용자 "1번으로 진행해줘. 맥os용과 윈도우 용 둘 다 만들어줘" → 아이콘 1(인화 한 장), 'B + C' 시안
- [x] 2. 앱 제작 v1.0.0 (2026-12-17) — PaperROAD 구조 그대로 (Swift 껍데기 + WKWebView + Go 엔진 · Windows 는 같은 exe 가 실행기+엔진, Edge/Chrome 앱 창)
- [x] 3. 맥 빌드 서버 빌드 · smoke 시험 — v1.0.0 build=ok · smoke=ok (aa88630, 2026-12-17). 실제 맥 스크린샷으로 화면 확인
- [x] 4. 사용 가이드 이미지(맥 · Windows) + download/ImageROAD.zip · ImageROAD-Windows.zip + README '앱 받기'

## 내보낸 버전
- v1.0.0 (2026-12-17) 첫 버전 — 맥 · Windows
  - 맥 받기: https://github.com/NeverthelessD/ImageROAD/raw/main/download/ImageROAD.zip
  - Windows 받기: https://github.com/NeverthelessD/ImageROAD/raw/main/download/ImageROAD-Windows.zip
  - Windows 판은 리눅스에서 만들어요(scripts/build-win.sh) — 실제 Windows 에서는 아직 시험하지 못함(Edge/Chrome 화면은 리눅스 Chromium 으로 확인)

- v1.0.1 (2026-12-17) 자동 보정 새로 만들기 — 사용자 "아이폰 자동 보정만큼 안 돼"
  - 맥 받기 · Windows 받기 주소는 위와 같음

## 자동 보정 (v1.0.1, `pipeline.js` PL.autoValues · PL.applyColor)
- 예전 문제: 전체 평균 색으로 따뜻함을 정해서 거의 모든 사진을 차갑게(따뜻함 −12) 만들었고, 밝은/어두운 부분이 사진 전체 곡선이라 하늘까지 같이 바뀌었음.
- 지금 순서: ① 화이트 밸런스(전체 평균 + 가장 밝은 곳으로 조명 어림 → 그 조명 아래 회색일 법한 곳만 다시 재기. 파란 쪽은 80%, 노란 쪽은 40%만,
  밝은 곳이 주황빛(노을 · 조명)이면 더 적게, 색조(초록↔자주)는 숨은 값 tint) ② 검은 점 bp · 흰 점 wp(숨은 값, 뿌연 사진)
  ③ 밝기(감마, 중간 밝기를 0.45 쪽으로 38%만 당김, 밤 사진 · 역광은 덜) ④ 어두운/밝은 부분 = **부분 밝기**(아이폰 '밝기 조절' 흉내):
  긴 쪽 320칸 격자에서 제곱근 밝기로 '빠른 가이드 필터'(경계 지킴) → 둘레 밝기에 따라 어두운 곳은 곱해서 밝히고 밝은 곳은 눌러요, 결(디테일)은 조금 살림
  ⑤ 대비(부드러운 S 곡선, 잘리지 않음) ⑥ 색감 진하기 = 바이브런스(덜 진한 색을 더, 피부색은 덜). 곡선은 색마다 적용 50% + 밝기만 50% (갈색이 누레지지 않게).
- 직접 움직이는 '밝은 부분 · 어두운 부분 · 색감 진하기' 슬라이더도 같은 새 방식으로 바뀜.
- 격자 계수는 원본 그림마다 한 번만(PL.baseCache, WeakMap) → 슬라이더 움직일 때 빠르게. 격자가 사진 크기와 상관없어 미리 보기 = 저장 결과.
- 시험 사진: Zero-DCE 저장소의 DICM · LIME 시험 사진(역광 · 어두운 실내 · 밤 · 노을) + scikit-image · OpenCV 사진 + 일부러 색을 틀어 만든 사진.
  비교 도구는 작업 환경의 harness.html(예전 pipeline 을 PLold 로 같이 불러 원본 | 예전 | 새로 3칸)로 만들었음.

## 다음에 내보낼 때 (순서)
1. VERSION 올리기 → 커밋 · 푸시 → 맥 빌드 서버 결과(ci-results) build=ok · smoke=ok 확인 · 스크린샷 확인
2. `bash scripts/build-win.sh --notes "바뀐 점"` (끝의 '맥 zip 없음' 오류는 다음 단계에서 해결돼요)
3. `bash scripts/release.sh --notes "바뀐 점"` → releases/ · download/ 갱신 → 커밋 · 푸시 → 두 링크가 200 인지 확인

## 기능 (사용자 요청 2026-12-17)
- 자르기 · 돌리기(90° · 뒤집기 · 기울기 바로잡기) — 도구 막대에서는 한 도구 '자르기·돌리기'
- 크기 바꾸기 (픽셀 / 퍼센트, 비율 지키기, 자주 쓰는 크기, 원본보다 크게 늘리지 않기)
- 밝기 · 색 (밝기 · 대비 · 밝은 부분 · 어두운 부분 · 따뜻함 · 색감 진하기 · 선명하게)
  + **자동 보정**: 아이폰 '자동'처럼 한 번 누르면 알아서 맞춤. 자동이 바꾼 값이 슬라이더에 보이고 직접 더 고칠 수 있음, '자동 세기' 0–100%, 다시 누르면 꺼짐
- 필터 (원본 · 따뜻하게 · 차분하게 · 흑백 · 필름 · 선명하게) + 강도
- 모자이크: **네모로 고르기 · 원형으로 고르기 · 붓으로 칠하기**, 가리는 모양(네모 칸 / 흐리게), 칸 크기, '가린 곳' 목록(하나씩 지우기)
- 여러 장 한꺼번에: '모든 사진에 할 일' 목록(크기 · 밝기·색 · 필터 …) + 형식 · 새 이름 · 저장할 곳, 진행률 · 멈추기, 열 수 없는 파일은 건너뜀
- 글자 넣기: 넣지 않음 (사용자 "없어도 괜찮을 것 같긴해")
- 작업 기록: 고친 단계가 차례로 쌓이고, 체크를 끄면 그 단계만 빠짐(비파괴 편집)
- 원본과 비교: 사진 위 세로 비교선을 끌어서 원본 ↔ 결과
- 저장: JPG · PNG · HEIC · WEBP, 품질, 기본은 '새 파일로 저장(원본 그대로)', 덮어쓰기는 고를 때만

## 디자인 결정 (확정 2026-12-17)
- 분위기: 따뜻한 탁자 위에 흰 테두리 인화 사진 한 장(B) + 오른쪽 칸에 '작업 기록'과 지금 도구 설정(C).
  도구는 아래에 떠 있는 유리 막대(Liquid Glass 흉내, 떠 있는 길잡이 층에만). 저장 창도 떠 있는 유리 판.
- 색 (라이트 / 다크)
  탁자 --table #F2EEE7 / #1E1C1A · 면 --surface #FFFDF9 / #2A2724 · 글 --text #2A2622 / #F1ECE4 ·
  흐린 글 --text2 #665E53 / #A89F93 · 선 --line #E2DACE / #3B3631 · 우물 --well #EAE4DA / #34302C ·
  인화지 테두리 --print #FFFFFF / #3A3632 ·
  강조(자두) --accent #8E3F6E / #C77BA6 · 강조 위 글 --on-accent #FFF8FB / #2A1420 ·
  강조 글자 --accent-ink #7D3460 / #E3A9C9 · 옅은 강조 --accent-soft #F3E4EC / #3A2632 · 경고 #B4541C
- 글꼴: **모든 글자 고운돋움(Gowun Dodum, OFL)** — 사용자 요청. 굵기가 한 가지라 위계는 크기 · 색으로.
  기본 14px, 작은 글 12px, 소제목 17px, 칸 제목 20px, 로고 34px.
- 간격 4 · 8 · 12 · 16 · 20 · 24 · 32, 모서리 8 · 12 · 20(+ 알약 999), 오른쪽 칸 폭 320, 창 기본 1200 × 760.
- 앱 아이콘: **1번 '인화 한 장'** 확정 → app/AppIcon.png (1024, icons.py 로 그림) · AppIcon.svg
- 화면 아이콘: Lucide(ISC) 선 아이콘 1.75 두께 / 맥 도구 막대는 SF Symbols.
- 맨 아래 'made by. Nevertheless_D' (오른쪽 칸 아래 · 처음 화면 · 설정 창).

## 시안 만드는 법 (다음 Claude용)
- 시안 원본(템플릿 · gen.py)은 저장소 design/mockup-src/ 에 있음(경로는 당시 작업 환경 기준).
  다시 고칠 때는 캔버스의 project/*.dc.html 을 read_file 로 읽어서 고친다.
- 시안 속 사진은 scikit-image · OpenCV 의 공개 테스트 사진(coffee · chelsea · building · home · fruits · rocket).

## 구조 (v1.0.0)
- 엔진(Go, `engine/`): PaperROAD 에서 가져온 공통 부품(main · supervise · update · diag · launcher_windows · winps · files · outputs · fsname)
  + `save.go`(저장 · HEIC 쓰기(sips) · 덮어쓰기(임시 파일 → 한 번에 바꾸기) · 여러 장 결과 폴더 · TIFF→PNG). 포트 47963.
- 사진 고치기는 **화면(그림판 canvas)** 이 해요: `web/js/pipeline.js`
  순서: 모자이크(원본 좌표, 자르기 전에 그려서 자르거나 돌려도 그 자리) → 자르기·돌리기(90°·뒤집기·기울기, 빈 모서리 없게 키움) → 밝기·색 → 필터 → 크기.
  미리 보기는 긴 쪽 1800px 로 줄인 사진, 저장은 원래 크기(5천만 화소 넘으면 줄임). 자동 보정 값은 미리 보기에서 계산해 저장에도 그대로.
- 화면: `web/js/editor.js`(편집 · 작업 기록 · 도구 칸 · 저장 창) · `batch.js`(여러 장) · `main.js`(처음 화면 · 설정 · 업데이트 · 단축키 · 시험용 ui.smoke) · `core.js`
- 맥 도구 막대(NSToolbar): 뒤로 · 실행 취소 · 다시 실행 · 저장하기(자두색) · 설정 — 화면이 `{type:'toolbar'}` 로 상태를 알려 줘요. 웹 머리의 단추는 맥에서 숨김(.webonly).
- 저장 형식: JPG · PNG 늘, HEIC 는 맥만(엔진 sips), WEBP 는 화면이 만들 수 있을 때만(Edge/Chrome 예, 맥 WKWebView 는 보통 아니오).
- 사진 정보(EXIF)는 저장하지 않음(가이드 · 저장 창에 적어 둠).
- 공통 기능: ⌫ = 뒤로(편집 → 여러 장 → 처음), 고른 모자이크가 있으면 ⌫ = 지우기, ⌘[ 도 뒤로 · 창 맨 위 DragStrip(52pt) · made by.
- 사용 가이드: `docs/guide.html`(맥) · `guide.html#win`(Windows) → `python3 scripts/guide.py`
- 시험: 리눅스에서 `go test ./...` + Playwright 로 화면 돌려 보기(작업 환경), 맥은 빌드 서버 `scripts/smoke-mac.sh`(I 사진 작업 · S 화면 스크린샷 · A~G 앱 구조).
