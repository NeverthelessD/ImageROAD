package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSameFormat(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{{"jpeg", "jpg", true}, {"jpg", "jpg", true}, {"heif", "heic", true}, {"png", "jpg", false}}
	for _, c := range cases {
		if got := sameFormat(c.a, c.b); got != c.want {
			t.Errorf("sameFormat(%q,%q)=%v", c.a, c.b, got)
		}
	}
}

func TestKindOf(t *testing.T) {
	for _, n := range []string{"a.JPG", "b.heic", "c.tiff", "d.webp", "e.png", "f.bmp"} {
		if k, _ := kindOf(n); k != "image" {
			t.Errorf("%s should be an image", n)
		}
	}
	for _, n := range []string{"a.pdf", "b.txt", "c"} {
		if k, _ := kindOf(n); k != "" {
			t.Errorf("%s should not be an image", n)
		}
	}
}

func TestUniquePathAndSaveDir(t *testing.T) {
	dir := t.TempDir()
	p1 := uniquePath(dir, "사진_수정.jpg")
	os.WriteFile(p1, []byte("x"), 0o644)
	p2 := uniquePath(dir, "사진_수정.jpg")
	if p1 == p2 || filepath.Dir(p2) != dir {
		t.Fatalf("unique path did not add a number: %s %s", p1, p2)
	}
	a := &App{}
	it := &Item{Dir: dir, Base: "사진"}
	d, moved, err := a.saveDir(it, saveMeta{Result: true})
	if err != nil || moved || filepath.Base(d) != fsName(resultFolder) {
		t.Fatalf("result folder: %v %v %v", d, moved, err)
	}
}

func TestSafeName(t *testing.T) {
	if got := safeName(" ../a/b:c "); got != "abc" {
		t.Errorf("safeName = %q", got)
	}
}
