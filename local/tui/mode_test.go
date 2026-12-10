package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestModeFileRoundTrip(t *testing.T) {
	t.Setenv("LRF_MODE_FILE", filepath.Join(t.TempDir(), "x", "mode.json"))
	if readMode() != "" {
		t.Fatal("unset mode should read as empty")
	}
	if err := writeMode("local"); err != nil || readMode() != "local" {
		t.Fatalf("local: %v %q", err, readMode())
	}
	if err := writeMode("farm"); err != nil || readMode() != "farm" {
		t.Fatalf("farm: %v %q", err, readMode())
	}
	if err := writeMode("both"); err == nil {
		t.Fatal("unknown modes must be refused")
	}
}

func TestInvokedAsLrf(t *testing.T) {
	for in, want := range map[string]bool{
		"lrf": true, "/x/lrf": true, `C:\P\Harness\lrf.exe`: true, "LRF.EXE": true,
		"harness-local": false, "harness-local.exe": false, "harness": false,
	} {
		if got := invokedAsLrf(filepath.FromSlash(in)); got != want {
			t.Errorf("%q: got %v want %v", in, got, want)
		}
	}
}

func TestDispatchModeCommandAndLocalPassThrough(t *testing.T) {
	t.Setenv("LRF_MODE_FILE", filepath.Join(t.TempDir(), "mode.json"))
	devnull, _ := os.Open(os.DevNull)
	old := os.Stdout
	os.Stdout = devnull
	defer func() { os.Stdout = old }()
	if code, ok := dispatch("lrf", []string{"mode", "local"}); !ok || code != 0 || readMode() != "local" {
		t.Fatalf("lrf mode local: %d %v %q", code, ok, readMode())
	}
	// local mode: lrf runs this (local) TUI, so dispatch hands back
	if _, ok := dispatch("lrf", []string{"--chat", "x"}); ok {
		t.Fatal("local mode must not dispatch to the farm TUI")
	}
	// harness-local is always local, whatever the mode
	_ = writeMode("farm")
	if _, ok := dispatch("harness-local", nil); ok {
		t.Fatal("harness-local must always run the local TUI")
	}
	if code, ok := dispatch("lrf", []string{"mode", "nope"}); !ok || code != 2 {
		t.Fatalf("bad mode: %d %v", code, ok)
	}
}
