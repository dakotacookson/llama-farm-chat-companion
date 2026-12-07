package ui

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/dakotacookson/llama-rpc-farm/tui/internal/api"
)

// The TUI only talks to the local Harness: no farm sign-in, no /sync.
func TestNoFarmCommands(t *testing.T) {
	for _, c := range localCommands {
		switch c.Name {
		case "login", "local", "sync":
			t.Fatalf("/%s must not exist in the local-only TUI", c.Name)
		}
	}
	// the one way back to farm mode is /mode (it hands over to the farm TUI)
	var keep []string
	for _, line := range strings.Split(helpText, "\n") {
		if !strings.HasPrefix(strings.TrimSpace(line), "/mode ") {
			keep = append(keep, line)
		}
	}
	help := strings.ToLower(strings.Join(keep, "\n"))
	for _, bad := range []string{"/login", "/sync", "/local", "farm"} {
		if strings.Contains(help, bad) {
			t.Fatalf("helpText still mentions %q", bad)
		}
	}
}

func TestFooterSaysLocal(t *testing.T) {
	m := New(Options{URL: "http://127.0.0.1:5555", Key: "t"})
	if got := m.connectionLabel(); got != "local · this computer" {
		t.Fatalf("connectionLabel = %q", got)
	}
}

// A 401 means the Harness restarted with a new launch token: reattach once
// instead of showing a login screen.
func TestUnauthorizedReattachesToTheLocalHarness(t *testing.T) {
	calls := 0
	m := New(Options{URL: "http://127.0.0.1:1", Key: "old",
		StartLocal: func(context.Context) (string, string, error) {
			calls++
			return "http://127.0.0.1:2", "new", nil
		}})
	_, cmd := m.Update(errMsg{&api.HTTPError{Status: 401, Msg: "unauthorized"}})
	if cmd == nil {
		t.Fatal("expected a reattach command")
	}
	msg := cmd()
	ready, ok := msg.(localReadyMsg)
	if !ok || calls != 1 {
		t.Fatalf("got %T (%d calls)", msg, calls)
	}
	m.Update(ready)
	if m.client.Base != "http://127.0.0.1:2" || m.client.Key != "new" || m.reattaching {
		t.Fatalf("client not updated: %s %s %v", m.client.Base, m.client.Key, m.reattaching)
	}
}

func TestSecondFailureIsShownNotRetriedForever(t *testing.T) {
	m := New(Options{URL: "http://127.0.0.1:1", Key: "k",
		StartLocal: func(context.Context) (string, string, error) {
			return "", "", errors.New("the local Harness is not installed")
		}})
	_, cmd := m.Update(errMsg{errors.New("cannot reach")})
	msg := cmd()
	m.Update(msg) // the reattach error
	if m.reattaching {
		t.Fatal("must stop after one reattach attempt")
	}
	if !strings.Contains(m.err, "not installed") {
		t.Fatalf("error not surfaced: %q", m.err)
	}
}
