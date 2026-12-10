package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	tea "github.com/charmbracelet/bubbletea"

	"github.com/dakotacookson/llama-rpc-farm/tui/internal/api"
	"github.com/dakotacookson/llama-rpc-farm/tui/internal/ui"
)

type fileConfig struct {
	Chat      string `json:"chat"`
	Model     string `json:"model"`
	Theme     string `json:"theme,omitempty"`
	ThemeMode string `json:"theme_mode,omitempty"`
}

func configPath() string {
	dir, err := os.UserConfigDir()
	if err != nil || dir == "" {
		dir = "."
	}
	return filepath.Join(dir, "llama-harness", "harness.json")
}

// outboxPath stores the one message whose turn was interrupted (stream
// dropped, Harness restarted) so /retry still works after a relaunch.
func outboxPath() string {
	return filepath.Join(filepath.Dir(configPath()), "harness-outbox.json")
}

func loadOutbox() string {
	var v struct {
		Text string `json:"text"`
	}
	if readJSONFile(outboxPath(), &v) != nil {
		return ""
	}
	return strings.TrimSpace(v.Text)
}

func saveOutbox(text string) {
	p := outboxPath()
	text = strings.TrimSpace(text)
	if text == "" {
		_ = os.Remove(p)
		return
	}
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	b, _ := json.MarshalIndent(map[string]string{"text": text}, "", "  ")
	_ = os.WriteFile(p, b, 0o600)
}

func readJSONFile(p string, v any) error {
	b, err := os.ReadFile(p)
	if err != nil {
		return err
	}
	b = bytes.TrimPrefix(b, []byte{0xEF, 0xBB, 0xBF})
	return json.Unmarshal(b, v)
}

func loadFileConfig() fileConfig {
	var c fileConfig
	_ = readJSONFile(configPath(), &c)
	return c
}

func saveFileConfig(c fileConfig) {
	p := configPath()
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	b, _ := json.MarshalIndent(c, "", "  ")
	_ = os.WriteFile(p, b, 0o600)
}

func main() {
	// `lrf mode [farm|local]` shows or sets the mode (mode.go)
	if code, handled := dispatch(os.Args[0], os.Args[1:]); handled {
		os.Exit(code)
	}
	// lrf follows the app's mode: farm runs the farm TUI, local runs this
	// one. /mode in either TUI saves the other mode and quits back here, and
	// this loop opens the other TUI, so switching back and forth never nests
	// one TUI inside another. harness-local (not lrf) starts in local mode.
	// In farm mode the arguments are the farm TUI's, passed through unparsed.
	if invokedAsLrf(os.Args[0]) && readMode() != modeLocal {
		if code := runFarmTUI(os.Args[1:]); code != modeSwitchExit {
			os.Exit(code)
		}
		os.Args = os.Args[:1]
	}
	c := loadFileConfig()
	chat := flag.String("chat", c.Chat, "chat id to open")
	model := flag.String("model", c.Model, "chat model id")
	save := flag.Bool("save", false, "save chat/model to user config")
	help := flag.Bool("help", false, "show help")
	check := flag.Bool("check", false, "start or attach to the local Harness and print its status")
	flag.Parse()
	if *help {
		fmt.Println(ui.RenderHelp())
		return
	}
	if *check {
		url, key, err := attachLocal()
		if err != nil {
			fmt.Fprintln(os.Stderr, "harness:", err)
			os.Exit(1)
		}
		cl := api.New(url, key)
		var out map[string]any
		err = cl.Get(context.Background(), "/api/version", &out)
		fmt.Printf("url=%s key=%t err=%v out=%v\n", url, key != "", err, out)
		return
	}
	if *save {
		saveFileConfig(fileConfig{Chat: *chat, Model: *model, Theme: c.Theme, ThemeMode: c.ThemeMode})
	}

	for {
		if runLocal(&c, *chat, *model) != modeFarm {
			return
		}
		// /mode farm: the farm TUI, then back to local if it switches again
		if code := runFarmTUI(nil); code != modeSwitchExit {
			os.Exit(code)
		}
	}
}

func attachLocal() (string, string, error) {
	// The TUI only talks to the local Harness on this computer: attach to the
	// running app (or start it) through its runtime file, like the desktop
	// app does. No farm, no sign-in.
	fmt.Println("starting the local Harness…")
	ctx, cancel := context.WithTimeout(context.Background(), sidecarStartWait+10*time.Second)
	defer cancel()
	return attachStandalone(ctx)
}

// runLocal runs the local TUI once and returns the mode /mode switched to
// ("" when the user just quit).
func runLocal(c *fileConfig, chat, model string) string {
	url, key, err := attachLocal()
	if err != nil {
		fmt.Fprintln(os.Stderr, "harness:", err)
		os.Exit(1)
	}
	tuiModel := ui.New(ui.Options{
		URL: url, Key: key, Chat: chat, Model: model,
		Theme: c.Theme, ThemeMode: c.ThemeMode,
		// reattach (or restart) the local Harness if it went away
		StartLocal: attachStandalone,
		SaveTheme: func(theme, mode string) {
			c.Theme, c.ThemeMode = theme, mode
			saveFileConfig(fileConfig{Chat: chat, Model: model, Theme: theme, ThemeMode: mode})
		},
		LoadOutbox: loadOutbox,
		SaveOutbox: saveOutbox,
		Mode:       readMode,
		SetMode:    writeMode,
	})
	// Native terminal selection/copy/paste is the default: enabling mouse
	// reporting hijacks the terminal's own selection and makes drags laggy.
	// Opt in to in-app click targets (tool cards, agent rows) with LRF_MOUSE=1.
	progOpts := []tea.ProgramOption{tea.WithAltScreen()}
	if ui.MouseEnabled() {
		progOpts = append(progOpts, tea.WithMouseCellMotion())
	}
	p := tea.NewProgram(tuiModel, progOpts...)
	final, err := p.Run()
	if err != nil {
		fmt.Fprintln(os.Stderr, "harness:", err)
		os.Exit(1)
	}
	// Restore the terminal's default foreground/background after the TUI.
	fmt.Print("\x1b]110\x07\x1b]111\x07")
	if m, ok := final.(*ui.Model); ok {
		if m.SwitchedTo() == modeFarm {
			return modeFarm
		}
		if cmd := m.ExitResumeCommand(); cmd != "" {
			fmt.Println("\nResume this chat: " + cmd)
		}
	}
	return ""
}
