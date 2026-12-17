package main

// 저장하기
//
// 사진 고치기는 화면(그림판, canvas)이 해요. 화면이 다 고친 그림을 JPG · PNG · WEBP 로 만들어 보내면
// 엔진은 알맞은 자리에 파일로 써요. HEIC 는 화면이 PNG 로 보내고 엔진이 맥의 sips 로 바꿔요 (맥만).
//   - 새 파일로 저장(기본): 원본 옆에 "<이름>_수정.jpg" (같은 이름이 있으면 " (2)" …). 원본 폴더에 쓸 수 없으면 다운로드 폴더
//   - 원본에 덮어쓰기: 같은 폴더에 임시 파일로 다 쓴 뒤 한 번에 바꿔요 (쓰다가 멈춰도 원본이 망가지지 않게)
//   - 여러 장 한꺼번에: 원본 폴더 안의 "ImageROAD 결과" 폴더에 모아요
// 원본은 '덮어쓰기'를 고를 때만 바뀌어요.

import (
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	_ "golang.org/x/image/bmp"
	"golang.org/x/image/tiff"
)

const resultFolder = "ImageROAD 결과"

type saveMeta struct {
	ID       string `json:"id"`
	Format   string `json:"format"`   // jpg | png | webp | heic
	Quality  int    `json:"quality"`  // 1–100 (HEIC 만 엔진이 써요)
	Mode     string `json:"mode"`     // new | overwrite
	Suffix   string `json:"suffix"`   // 새 이름 꼬리 (기본 "_수정")
	Folder   string `json:"folder"`   // beside | ask
	Dir      string `json:"dir"`      // folder=ask 일 때 고른 폴더
	Result   bool   `json:"result"`   // 그 폴더 안의 "ImageROAD 결과" 폴더에 (여러 장 한꺼번에)
	Summary  string `json:"summary"`  // 최근 작업에 보여 줄 한 줄 ("자르기 4:3 · 자동 보정")
	Thumb    string `json:"thumb"`    // 최근 작업 썸네일 (작은 JPEG data URL)
	NoRecent bool   `json:"noRecent"` // 여러 장 한꺼번에: 한 장씩은 최근 작업에 넣지 않아요
}

func canWriteHEIC() bool { return !isWindows && canConvertHEIC() }

// POST multipart: meta(JSON) + file(그림) → {path, name, dir}
func (a *App) handleSave(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<30)
	mr, err := r.MultipartReader()
	if err != nil {
		jsonError(w, 400, "저장할 그림을 받지 못했어요")
		return
	}
	var meta saveMeta
	tmp := ""
	defer func() {
		if tmp != "" {
			os.Remove(tmp)
		}
	}()
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			jsonError(w, 400, "그림을 받다가 끊겼어요")
			return
		}
		switch part.FormName() {
		case "meta":
			b, _ := io.ReadAll(io.LimitReader(part, 1<<20))
			if json.Unmarshal(b, &meta) != nil {
				jsonError(w, 400, "bad request")
				return
			}
		case "file":
			f, err := os.CreateTemp(a.files.workDir(), "save-*")
			if err != nil {
				jsonError(w, 500, "임시 파일을 만들지 못했어요")
				return
			}
			tmp = f.Name()
			if _, err := io.Copy(f, part); err != nil {
				f.Close()
				jsonError(w, 400, "그림을 받다가 끊겼어요")
				return
			}
			f.Close()
		}
		part.Close()
	}
	if tmp == "" {
		jsonError(w, 400, "저장할 그림이 없어요")
		return
	}
	it, ok := a.files.Get(meta.ID)
	if !ok {
		jsonError(w, 404, "사진을 찾지 못했어요. 사진을 다시 열어 주세요")
		return
	}
	ext := strings.ToLower(meta.Format)
	switch ext {
	case "jpg", "png", "webp":
	case "heic":
		if !canWriteHEIC() {
			jsonError(w, 400, "이 컴퓨터에서는 HEIC 로 저장할 수 없어요. JPG 로 저장해 주세요")
			return
		}
		out := tmp + ".heic"
		q := meta.Quality
		if q <= 0 || q > 100 {
			q = 85
		}
		cmd := exec.Command("/usr/bin/sips", "-s", "format", "heic", "-s", "formatOptions", fmt.Sprint(q), tmp, "--out", out)
		if b, err := cmd.CombinedOutput(); err != nil || !fileExists(out) {
			log.Printf("sips heic out: %v %s", err, b)
			os.Remove(out)
			jsonError(w, 500, "HEIC 로 바꾸지 못했어요. JPG 로 저장해 주세요")
			return
		}
		os.Remove(tmp)
		tmp = out
	default:
		jsonError(w, 400, "저장할 수 없는 형식이에요")
		return
	}

	var final string
	moved := false
	if meta.Mode == "overwrite" {
		if it.Uploaded || it.Dir == "" {
			jsonError(w, 400, "끌어다 놓은 사진은 원본 자리를 몰라서 덮어쓸 수 없어요. 새 파일로 저장해 주세요")
			return
		}
		if !sameFormat(it.Ext, ext) {
			jsonError(w, 400, "원본과 다른 형식으로는 덮어쓸 수 없어요. 새 파일로 저장해 주세요")
			return
		}
		final = it.path
		staged := filepath.Join(it.Dir, "."+randID(4)+".imageroad-saving")
		if st, err := os.Stat(final); err == nil {
			defer os.Chmod(final, st.Mode().Perm()) // 원본의 권한 그대로
		}
		if err := copyPlain(tmp, staged); err != nil {
			os.Remove(staged)
			jsonError(w, 500, saveErr("덮어쓰기", final, err))
			return
		}
		if err := os.Rename(staged, final); err != nil {
			os.Remove(staged)
			jsonError(w, 500, saveErr("덮어쓰기", final, err))
			return
		}
		st, _ := os.Stat(final)
		if st != nil {
			it.Size, it.Mtime = st.Size(), st.ModTime().UnixMilli()
		}
	} else {
		dir, mv, err := a.saveDir(it, meta)
		moved = mv
		if err != nil {
			jsonError(w, 400, err.Error())
			return
		}
		suffix := meta.Suffix
		if suffix == "" && !meta.Result {
			suffix = "_수정"
		}
		suffix = safeName(suffix)
		final = uniquePath(dir, it.Base+suffix+"."+ext)
		if err := moveInto(tmp, final); err != nil {
			jsonError(w, 500, saveErr("저장", final, err))
			return
		}
		tmp = ""
		os.Chmod(final, 0o644) // 임시 파일은 나만 읽을 수 있게 만들어져서, 보통 파일처럼 바꿔요
	}
	name := composeHangul(filepath.Base(final))
	if !meta.NoRecent {
		a.outs.add(Recent{Path: final, Name: name, Task: "edit", Count: 1, Summary: clip(meta.Summary, 80), Thumb: smallThumb(meta.Thumb)})
	} else {
		a.outs.remember(final)
	}
	st, _ := os.Stat(final)
	size := int64(0)
	if st != nil {
		size = st.Size()
	}
	writeJSON(w, map[string]any{"ok": true, "path": final, "name": name, "size": size,
		"dir": composeHangul(filepath.Base(filepath.Dir(final))), "dirPath": filepath.Dir(final), "moved": moved})
}

// saveDir: 새 파일을 둘 폴더 (원본 옆 · 고른 폴더, 안 되면 다운로드) + 여러 장이면 그 안의 결과 폴더
func (a *App) saveDir(it *Item, meta saveMeta) (string, bool, error) {
	base, moved := it.Dir, false
	if meta.Folder == "ask" {
		if meta.Dir == "" || !writable(meta.Dir) {
			return "", false, errors.New("고른 폴더에 저장할 수 없어요. 다른 폴더를 골라 주세요")
		}
		base = meta.Dir
	} else if base == "" || !writable(base) {
		base, moved = downloadsDir(), it.Dir != ""
		os.MkdirAll(base, 0o755)
		if !writable(base) {
			return "", false, errors.New("다운로드 폴더에 저장할 수 없어요")
		}
	}
	if meta.Result {
		d := filepath.Join(base, fsName(resultFolder))
		if err := os.MkdirAll(d, 0o755); err != nil || !writable(d) {
			return "", false, errors.New("결과 폴더를 만들지 못했어요")
		}
		return d, moved, nil
	}
	return base, moved, nil
}

func sameFormat(a, b string) bool {
	norm := func(x string) string {
		switch x {
		case "jpeg":
			return "jpg"
		case "heif":
			return "heic"
		}
		return x
	}
	return norm(a) == norm(b)
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// smallThumb keeps only a small JPEG data URL (최근 작업 썸네일, 60KB 까지)
func smallThumb(s string) string {
	if !strings.HasPrefix(s, "data:image/jpeg;base64,") || len(s) > 60_000 {
		return ""
	}
	return s
}

// POST {dir, count, summary, thumb} — 여러 장 한꺼번에가 끝나면 결과 폴더를 최근 작업에 넣어요
func (a *App) handleBatchDone(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Dir     string `json:"dir"`
		Count   int    `json:"count"`
		Summary string `json:"summary"`
		Thumb   string `json:"thumb"`
	}
	readJSON(r, &in)
	if !a.outs.known(in.Dir) || !dirExists(in.Dir) {
		jsonError(w, 400, "결과 폴더를 찾지 못했어요")
		return
	}
	a.outs.add(Recent{Path: in.Dir, Name: composeHangul(filepath.Base(in.Dir)), Task: "batch", Count: in.Count, Folder: true,
		Summary: clip(in.Summary, 80), Thumb: smallThumb(in.Thumb)})
	writeJSON(w, map[string]any{"ok": true})
}

// POST {path} — 최근 작업의 파일을 다시 열어요
func (a *App) handleOpenRecent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Path string `json:"path"`
	}
	readJSON(r, &in)
	if !a.outs.known(in.Path) {
		jsonError(w, 400, "파일을 찾지 못했어요")
		return
	}
	if !fileExists(in.Path) {
		jsonError(w, 404, "파일이 없어졌어요. 옮기거나 지웠을 수 있어요")
		return
	}
	if dirExists(in.Path) {
		ents, _ := os.ReadDir(in.Path)
		var paths []string
		for _, e := range ents {
			if k, _ := kindOf(e.Name()); k != "" && !strings.HasPrefix(e.Name(), ".") {
				paths = append(paths, filepath.Join(in.Path, e.Name()))
			}
		}
		writeJSON(w, a.files.openPaths(paths, false))
		return
	}
	writeJSON(w, a.files.openPaths([]string{in.Path}, false))
}

// ---------------------------------------------------------------- TIFF → PNG (Edge · Chrome 은 TIFF 를 못 그려요)

var tiffMu sync.Mutex

func (f *Files) tiffPNG(it *Item) (string, error) {
	tiffMu.Lock()
	defer tiffMu.Unlock()
	out := filepath.Join(f.workDir(), "tiff", it.ID+".png")
	if fileExists(out) {
		return out, nil
	}
	in, err := os.Open(it.path)
	if err != nil {
		return "", errors.New("사진을 열지 못했어요")
	}
	defer in.Close()
	img, err := tiff.Decode(in)
	if err != nil {
		// 맥은 sips 가 더 많은 TIFF 를 읽어요
		if !isWindows && fileExists("/usr/bin/sips") {
			os.MkdirAll(filepath.Dir(out), 0o755)
			if b, err2 := exec.Command("/usr/bin/sips", "-s", "format", "png", it.path, "--out", out).CombinedOutput(); err2 == nil && fileExists(out) {
				return out, nil
			} else {
				log.Printf("sips tiff: %v %s", err2, b)
			}
		}
		return "", errors.New("TIFF 사진을 읽지 못했어요. 파일이 망가졌을 수 있어요")
	}
	return out, writePNG(out, img)
}

func writePNG(path string, img image.Image) error {
	os.MkdirAll(filepath.Dir(path), 0o755)
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	enc := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := enc.Encode(f, img); err != nil {
		f.Close()
		os.Remove(path)
		return err
	}
	return f.Close()
}
