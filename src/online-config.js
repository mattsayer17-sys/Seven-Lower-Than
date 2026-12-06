'use strict';
// The Supabase project online play talks to. The key is the public (publishable) one, which is meant to ship in the app.
module.exports = { url: 'https://fmgyzabdkityfyakmqhg.supabase.co', key: 'sb_publishable_i67wYdkcK7HxkGIBnCHbjw_-6ry88QV',
  // Cloudflare Turnstile site key (public). Empty: no captcha. Set it before switching captcha on in Supabase Auth.
  turnstile: '',
  // Save your progress (email codes). Off until Supabase Auth has a custom SMTP sender and the {{ .Token }} templates;
  // the built-in mailer only reaches the project's own team, so players would never get their code.
  saveProgress: false };
