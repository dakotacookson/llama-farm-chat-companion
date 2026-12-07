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
	// lrf follows the app's mode (mode.go): farm runs the farm TUI; also
	// `lrf mode farm|local`
	if code, handled := dispatch(os.Args[0], os.Args[1:]); handled {
		os.Exit(code)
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

	// The TUI only talks to the local Harness on this computer: attach to the
	// running app (or start it) through its runtime file, like the desktop
	// app does. No farm, no sign-in.
	fmt.Println("starting the local Harness…")
	ctx, cancel := context.WithTimeout(context.Background(), sidecarStartWait+10*time.Second)
	url, key, err := attachStandalone(ctx)
	cancel()
	if err != nil {
		fmt.Fprintln(os.Stderr, "harness:", err)
		os.Exit(1)
	}
	if *check {
		cl := api.New(url, key)
		var out map[string]any
		err := cl.Get(context.Background(), "/api/version", &out)
		fmt.Printf("url=%s key=%t err=%v out=%v\n", url, key != "", err, out)
		return
	}
	if *save {
		saveFileConfig(fileConfig{Chat: *chat, Model: *model, Theme: c.Theme, ThemeMode: c.ThemeMode})
	}
	tuiModel := ui.New(ui.Options{
		URL: url, Key: key, Chat: *chat, Model: *model,
		Theme: c.Theme, ThemeMode: c.ThemeMode,
		// reattach (or restart) the local Harness if it went away
		StartLocal: attachStandalone,
		SaveTheme: func(theme, mode string) {
			c.Theme, c.ThemeMode = theme, mode
			saveFileConfig(fileConfig{Chat: *chat, Model: *model, Theme: theme, ThemeMode: mode})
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
			// /mode farm: hand the terminal to the farm TUI right away
			os.Exit(runFarmTUI(nil))
		}
		if cmd := m.ExitResumeCommand(); cmd != "" {
			fmt.Println("\nResume this chat: " + cmd)
		}
	}
}
