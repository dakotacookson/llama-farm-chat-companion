package ui

import "testing"

func TestBackendPickerOpensModalAndChoosesModel(t *testing.T) {
	m := New(Options{})
	defs := []backendDef{
		{ID: "farm", Label: "Farm", Available: true},
		{ID: "claude-code", Label: "Claude Code", Available: true,
			Models: []backendModel{{Value: "default", Name: "Default"}, {Value: "opus", Name: "Opus"}}},
		{ID: "codex", Label: "Codex", Code: "backend_unavailable"},
	}
	lp := m.backendPicker(defs, "farm")
	if lp.Kind != "backend" || len(lp.Items) != 3 || lp.Cursor != 0 || !lp.Items[0].Selected {
		t.Fatalf("backend picker: %+v", lp)
	}
	if lp.Items[2].Desc != "backend_unavailable" {
		t.Fatalf("unavailable reason not shown: %q", lp.Items[2].Desc)
	}
	// an unavailable backend is refused, nothing changes
	_ = m.applyBackendPicker("backend", []string{"codex"})
	if m.backend != "" {
		t.Fatalf("unavailable backend was set: %q", m.backend)
	}
	// a backend with several models opens the model picker
	cmd := m.applyBackendPicker("backend", []string{"claude-code"})
	msg, ok := cmd().(listPickerMsg)
	if !ok || msg.lp.Kind != "backend-model" || len(msg.lp.Items) != 2 || msg.lp.Items[0].Label != "Auto (Default)" {
		t.Fatalf("model picker: %#v", msg)
	}
	_ = m.applyBackendPicker("backend-model", []string{"opus"})
	if m.backend != "claude-code" || m.harnessModel != "opus" {
		t.Fatalf("chosen: %q %q", m.backend, m.harnessModel)
	}
}

func TestModeCommandLocalTUI(t *testing.T) {
	saved := ""
	m := New(Options{Mode: func() string { return "local" }, SetMode: func(s string) error { saved = s; return nil }})
	if msg, ok := m.runCommand("mode")().(listPickerMsg); !ok || msg.lp.Kind != "mode" || len(msg.lp.Items) != 2 {
		t.Fatalf("/mode should open a picker: %#v", msg)
	}
	_ = m.runCommand("mode farm")
	if saved != "farm" || m.SwitchedTo() != "farm" {
		t.Fatalf("/mode farm: saved %q switched %q", saved, m.SwitchedTo())
	}
}
