// The iPhone app wrapper (Capacitor). Everything here is a no-op on the web.
// Plugins are reached through window.Capacitor.Plugins, so the web bundle carries no native code.
const cap = () => window.Capacitor;
const plug = name => { const c = cap(); return c && c.Plugins ? c.Plugins[name] : null; };
export const plugin = plug;
export const isNative = () => { const c = cap(); return !!(c && c.isNativePlatform && c.isNativePlatform()); };

// A ?join=CODE from an invite link opened in the app (universal link or shiphead:// link).
export function joinCodeFrom(url) {
  try { return (new URL(url).searchParams.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); } catch (e) { return ''; }
}

// Start-up: status bar over the felt, hide the splash once the table is drawn, and route invite links into the lobby.
export function initNative({ onJoin, onAuth, onPlay, onResume }) {
  if (!isNative()) return;
  document.documentElement.classList.add('native');
  // Audio is activated on the first gesture and again when returning to the game.
  const SB = plug('StatusBar');
  try { if (SB) { SB.setStyle({ style: 'DARK' }); SB.setOverlaysWebView({ overlay: true }); } } catch (e) { /* older shells */ }
  const SS = plug('SplashScreen');
  if (SS) { try { SS.hide({ fadeOutDuration: 0 }); } catch (e) { /* already hidden */ } }
  const App = plug('App');
  if (App) {
    if (onResume) App.addListener('resume', onResume);
    const route = url => {
      if (!url) return;
      if (url.startsWith('com.playshiphead.app://callback')) {
        const B = plug('Browser');
        if (B) B.close().catch(() => {});
        onAuth?.(url);
        return;
      }
      const code = joinCodeFrom(url);
      if (code) return onJoin(code,url);
      let parsed;
      try { parsed = new URL(url); } catch { return; }
      if (parsed.protocol !== 'https:' || parsed.pathname !== '/') return;
      const mode = parsed.searchParams.get('play');
      if (mode === 'learn' || mode === 'home') onPlay?.(mode);
    };
    App.addListener('appUrlOpen', ev => route(ev?.url));
    // a cold start from a link: the launch URL carries the code
    if (App.getLaunchUrl) App.getLaunchUrl().then(r => route(r?.url)).catch(() => {});
  }
}

// Ask for notifications at a moment of value (after a first online game), once. The token goes to the server through `send`.
// Returns a promise of true when a token was registered.
let registering;
export function askForPush(send) {
  // Keep Android out of the APNs registration path until FCM is configured.
  if (cap()?.getPlatform?.() === 'android') return Promise.resolve(false);
  const P = plug('PushNotifications');
  if (!isNative() || !P) return Promise.resolve(false);
  if (registering) return registering;
  registering = (async () => {
    const listeners = [];
    let timeout;
    try {
      const permission = await P.requestPermissions();
      if (permission.receive !== 'granted') return false;
      let finish;
      const token = new Promise(resolve => { finish = resolve; });
      listeners.push(await P.addListener('registration', t => finish(t.value)));
      listeners.push(await P.addListener('registrationError', () => finish(null)));
      timeout = setTimeout(() => finish(null),12000);
      await P.register();
      const value = await token;
      return !!value && (await send(value))?.status === 200;
    } catch { return false; }
    finally {
      clearTimeout(timeout);
      for (const listener of listeners) await listener?.remove?.();
    }
  })().finally(() => { registering = null; });
  return registering;
}

// The inbox revalidates direct invitations, so a cancelled invite cannot be
// resurrected by tapping an old notification. Ordinary game alerts use codes.
export function onPushOpen(onJoin) {
  const P = plug('PushNotifications');
  if (!P) return;
  P.addListener('pushNotificationActionPerformed', a => {
    const data = a?.notification?.data;
    if (data?.invite) onJoin('');
    else if (data?.code) onJoin(String(data.code));
  });
}
