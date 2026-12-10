package main

// lrf follows the app's mode. The desktop app saves "farm" or "local" in
// <config>/Llama Farm Harness/mode.json (desktop/lib/mode.js). `lrf` is a copy
// of this local TUI; when it starts it reads that file every time:
//
//   farm  (or unset: the app's first run opens farm mode) -> runs the farm TUI
//         installed beside it (`harness`), passing the arguments through
//   local -> runs this local TUI
//
// `lrf mode [farm|local]` shows or sets the mode from any terminal. /mode in
// either TUI saves the other mode and quits back to lrf's loop (main.go),
// which opens the other TUI, so switching never nests TUIs. The app reads the
// mode when it starts, so a running app window switches on its next start.

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	modeFarm  = "farm"
	modeLocal = "local"
	// modeSwitchExit: the farm TUI exits with this after /mode local when
	// LRF_LAUNCHER=1 (started by this loop), instead of starting
	// harness-local itself, so the loop opens the local TUI in its place.
	modeSwitchExit = 75
)

func modeFile() string {
	if p := strings.TrimSpace(os.Getenv("LRF_MODE_FILE")); p != "" {
		return p
	}
	dir, err := os.UserConfigDir()
	if err != nil || dir == "" {
		home, _ := os.UserHomeDir()
		dir = filepath.Join(home, ".config")
	}
	return filepath.Join(dir, "Llama Farm Harness", "mode.json")
}

// readMode returns "farm", "local", or "" when the app has not chosen yet.
func readMode() string {
	var m struct {
		Mode string `json:"mode"`
	}
	if err := readJSONFile(modeFile(), &m); err != nil {
		return ""
	}
	if m.Mode == modeFarm || m.Mode == modeLocal {
		return m.Mode
	}
	return ""
}

func writeMode(mode string) error {
	if mode != modeFarm && mode != modeLocal {
		return fmt.Errorf("unknown mode %q (use farm or local)", mode)
	}
	p := modeFile()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(map[string]string{"mode": mode}, "", "  ")
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}

func exeName(base string) string {
	if runtime.GOOS == "windows" {
		return base + ".exe"
	}
	return base
}

// invokedAsLrf: this copy was started as `lrf` (the mode-following command),
// not as `harness-local` (always the local TUI).
func invokedAsLrf(arg0 string) bool {
	// either separator: a Windows path reads the same on every OS
	b := strings.ToLower(arg0)
	if i := strings.LastIndexAny(b, `/\`); i >= 0 {
		b = b[i+1:]
	}
	b = strings.TrimSuffix(b, ".exe")
	return b == "lrf"
}

// farmTUIPath is the farm TUI installed beside this binary.
func farmTUIPath() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	p := filepath.Join(filepath.Dir(self), exeName("harness"))
	if st, err := os.Stat(p); err != nil || st.IsDir() {
		return "", errors.New("the farm terminal app is not installed yet: open Llama Farm Harness in farm mode once (it installs it), or run `lrf mode local`")
	}
	return p, nil
}

// runFarmTUI hands the terminal to the farm TUI and returns its exit code.
func runFarmTUI(args []string) int {
	p, err := farmTUIPath()
	if err != nil {
		fmt.Fprintln(os.Stderr, "lrf:", err)
		return 1
	}
	cmd := exec.Command(p, args...)
	cmd.Env = append(os.Environ(), "LRF_LAUNCHER=1")
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			return ee.ExitCode()
		}
		fmt.Fprintln(os.Stderr, "lrf:", err)
		return 1
	}
	return 0
}

func modeLabel(m string) string {
	switch m {
	case modeLocal:
		return "local (the Harness on this computer)"
	case modeFarm:
		return "farm (connected to your Llama RPC Farm)"
	}
	return "farm (not chosen yet; the app starts in farm mode)"
}

// dispatch handles `lrf mode ...`; it returns (exit code, true) when it
// handled the run.
func dispatch(arg0 string, args []string) (int, bool) {
	if len(args) > 0 && args[0] == "mode" {
		if len(args) == 1 {
			fmt.Println("mode:", modeLabel(readMode()))
			fmt.Println("switch with: lrf mode farm | lrf mode local")
			return 0, true
		}
		want := strings.ToLower(strings.TrimSpace(args[1]))
		if err := writeMode(want); err != nil {
			fmt.Fprintln(os.Stderr, "lrf:", err)
			return 2, true
		}
		fmt.Println("mode:", modeLabel(want))
		fmt.Println("run lrf to open it. The app window switches the next time it starts.")
		return 0, true
	}
	return 0, false
}
