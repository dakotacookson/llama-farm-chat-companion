// Companion framing shared by the desktop shell and the local preview server.
// Keep the injected CSS in sync with Android MainActivity.companionJs.
const COMPANION_JS = `(function(){
  try {
    if (!document.getElementById('llama-companion-style')) {
      var st = document.createElement('style');
      st.id = 'llama-companion-style';
      st.textContent = '#sidebar,#sidebar-toggle{display:none!important}'
        + 'body{display:block!important;overflow:hidden!important;height:100vh!important}'
        + 'main{display:flex!important;flex-direction:column!important;height:100vh!important;padding:0!important;margin:0!important;overflow:hidden!important}'
        + '#farm-status-strip{flex:0 0 auto!important}'
        + 'main>.tab.active{flex:1 1 auto!important;min-height:0!important;overflow:auto!important}'
        + '#tab-assistant.active{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;height:auto!important;min-height:0!important;padding:0!important;overflow:hidden!important}'
        + '#tab-settings.active{flex:1 1 auto!important;height:auto!important;min-height:0!important;overflow:auto!important;padding:18px 20px!important}'
        + '.asst-header{flex:0 0 auto!important;padding:10px 16px!important;margin:0!important;border-bottom:1px solid var(--border-soft)!important;background:color-mix(in srgb,var(--surface) 78%,transparent)!important;backdrop-filter:blur(8px)}'
        + '.asst-wrap{flex:1 1 auto!important;min-height:0!important;display:flex!important}'
        + '.asst-shell{flex:1 1 auto!important;height:100%!important;min-height:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}'
        + '.asst-log{padding:16px 18px!important}'
        + '.asst-composer{padding:12px 16px 14px!important}'
        + '@media (max-width:720px){#farm-status-strip{display:none!important}'
        + '#tab-assistant .asst-composer{padding-bottom:max(12px,env(safe-area-inset-bottom))!important}'
        + '#asst-input,.asst-composer textarea,.asst-composer input{font-size:16px!important}}';
      document.head.appendChild(st);
    }
  } catch (e) {}
  try {
    var _hideLogin = function () {
      if (!localStorage.getItem('farm-access-key')) return;
      var lm = document.getElementById('login-modal');
      if (lm && !lm.classList.contains('hidden')) lm.classList.add('hidden');
      document.body.classList.remove('login-open', 'login-locked');
    };
    _hideLogin();
    for (var _i = 0; _i < 40; _i++) setTimeout(_hideLogin, _i * 250);
  } catch (e) {}
  try { switchToTab('assistant'); } catch (e) {}
})();`;

module.exports = { COMPANION_JS };
