package main

// 맥에서 새로 만드는 파일 · 폴더 이름의 한글 모양 (v1.4.3, 2026-12-16)
//
// 한글은 컴퓨터에 두 가지 모양으로 적을 수 있어요: 모아 쓴 '쪽'(NFC)과 풀어 쓴 'ㅉㅗㄱ'(NFD, 화면에서는 똑같이 보여요).
// 맥(Finder)은 파일을 찾을 때 늘 풀어 쓴 모양으로 찾아요. 맥 디스크(APFS)는 둘을 같게 봐 줘서 문제가 없지만,
// 회사 · 교회의 공유 폴더(NAS, SMB)는 글자를 그대로 비교해서 모아 쓴 이름의 파일을 Finder 가 못 찾아요(오류 -43),
// 엔진도 방금 만든 폴더를 가끔 못 찾았어요("no such file or directory" → 그림이 다운로드 폴더로 나뉨, 사용자 신고 2026-12-16).
// 그래서 맥에서는 우리가 만드는 이름을 Finder 와 같은 모양(애플식 NFD)으로 바꿔서 만들어요. Windows · 리눅스는 그대로.
// 애플식: 한자 호환 글자 등(U+2000–U+2FFF, U+F900–U+FAFF, U+2F800–U+2FAFF)은 풀지 않아요.

import (
	"runtime"
	"strings"

	"golang.org/x/text/unicode/norm"
)

func fsName(name string) string {
	if runtime.GOOS != "darwin" && env("FAKE_FSNAME") != "darwin" {
		return name
	}
	return appleNFD(name)
}

func appleNFD(s string) string {
	var b strings.Builder
	start := 0
	for i, r := range s {
		if (r >= 0x2000 && r <= 0x2FFF) || (r >= 0xF900 && r <= 0xFAFF) || (r >= 0x2F800 && r <= 0x2FAFF) {
			b.WriteString(norm.NFD.String(s[start:i]))
			b.WriteRune(r)
			start = i + len(string(r))
		}
	}
	b.WriteString(norm.NFD.String(s[start:]))
	return b.String()
}
