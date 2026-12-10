package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestDataDirFollowsInstallRoot(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("XDG layout")
	}
	home := t.TempDir()
	t.Setenv("LLAMA_FARM_DATA_DIR", "")
	t.Setenv("LLAMA_HARNESS_RUNTIME_DIR", "")
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	def := filepath.Join(home, ".config", "llama-harness-app")
	if got := standaloneDataDir(); got != def {
		t.Fatalf("default: got %q want %q", got, def)
	}
	if err := os.MkdirAll(def, 0o700); err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(home, "big", "LlamaHarness")
	if err := os.WriteFile(filepath.Join(def, "location.json"), []byte(`{"root": "`+root+`"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := standaloneDataDir(); got != filepath.Join(root, "data") {
		t.Fatalf("pointer: got %q", got)
	}
	if got := runtimeDir(standaloneDataDir()); got != filepath.Join(root, "runtime") {
		t.Fatalf("runtime: got %q", got)
	}
	t.Setenv("LLAMA_FARM_DATA_DIR", "/x")
	if got := standaloneDataDir(); got != "/x" {
		t.Fatalf("env wins: got %q", got)
	}
}
