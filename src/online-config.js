'use strict';
// The Supabase project online play talks to. The key is the public (publishable) one, which is meant to ship in the app.
module.exports = { url: 'https://fmgyzabdkityfyakmqhg.supabase.co', key: 'sb_publishable_i67wYdkcK7HxkGIBnCHbjw_-6ry88QV',
  // Cloudflare Turnstile site key (public). Empty: no captcha. Set it before switching captcha on in Supabase Auth.
  turnstile: '0x4AAAAAAGjTO5-p5PS-dD61',
  // Save your progress (email codes). Needs Supabase Auth custom SMTP (Resend, noreply@playshiphead.com) and the
  // {{ .Token }} templates (Magic link, Change email address). Both set 6 Dec; switch to false to hide it again.
  saveProgress: true,
  // Google and Apple sign-in (12 Dec). Off until the providers are set up in Supabase (Google client, Apple secret
  // and Client IDs) and the app's return address is on the redirect list. Switch on in one place.
  socialSignIn: false };
