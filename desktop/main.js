'use strict';
// Entry point: starts the farm half (main-farm.js) or the local half
// (main-local.js). They are separate programs that never run together; see
// lib/mode.js and agents/local-mode/SKILL.md.
const path = require('path');
const { app } = require('electron');
const mode = require('./lib/mode');

mode.init(app.getPath('userData'));

if (mode.current() === 'local') {
  // Local mode keeps its own window state, plugins and config (the folder the
  // separate Llama Harness app used, so an existing install carries over).
  app.setPath('userData', path.join(app.getPath('appData'), 'Llama Harness'));
  require('./main-local');
} else {
  require('./main-farm');
}
