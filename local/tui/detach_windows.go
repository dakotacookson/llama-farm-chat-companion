//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

const (
	createNewProcessGroup = 0x00000200
	createNoWindow        = 0x08000000
)

// detach starts the sidecar in its own hidden console so it outlives the TUI
// (closing this terminal does not close that console).
//
// Not DETACHED_PROCESS: a process with no console at all makes Windows open a
// new, visible console window for every console program it runs (the
// service's checks for claude, codex, git, docker... flashed terminal windows
// on the desktop), and DETACHED_PROCESS also cancels CREATE_NO_WINDOW. With a
// hidden console those programs share it and nothing shows, as when the
// desktop app starts the service (windowsHide).
func detach(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: createNewProcessGroup | createNoWindow,
		HideWindow:    true,
	}
}
