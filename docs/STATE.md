# Shiphead: current state

The single source of truth for what is live, what is in flight and what is next. Every session reads this first and
updates it before finishing (see CLAUDE.md). History is in CHANGELOG.md.

Last updated: 6 Dec 2026 06:30

## Live
- Site: https://playshiphead.com (bought 4 Dec on Vercel, $12.03/yr, auto-renew; www redirects to it). Also https://shiphead.vercel.app and https://seven-lower-than.vercel.app. Invite links and the iPhone app's universal links use playshiphead.com.
- Email: hello@, support@ and apple@playshiphead.com forward to Matt's Gmail through Forward Email's free DNS-only plan (MX mx1/mx2.forwardemail.net, TXT forward-email=..., SPF include:spf.forwardemail.net). Receive only; sending as hello@ needs a paid mailbox later. The TXT record shows the Gmail address publicly; Forward Email can encrypt it if that matters. Every push to `main` deploys to production.
- Server: Supabase project fmgyzabdkityfyakmqhg (London, eu-west-2), edge function `shed` v16 (server/build/handler-8f2b9debfb13.mjs, deployed 4 Dec at the #13 merge commit 9c1c77c). It is the whole stack: main (#12 table polish, #13 playtest polish) + v11 protection (rate limits, open-table caps, `delete_me`, `block`/`unblock`/`report`) + v12 push (`push_token`, APNs on deal and rematch, inactive until the APNS_* secrets are set) + v13 computer players (`add_bot`/`remove_bot`, `nudge`, `leave_game`). Backwards compatible with the live site.
- SQL applied: server/sql/2026-11-21-reactions-only.sql, server/sql/2026-11-21-rematch.sql, server/sql/2026-11-24-protection.sql (shed_hits + shed_hit(), profile writes server-only, cascading deletes, reports with target/code/name_seen, pg_cron `shed-cleanup` hourly at :17), server/sql/2026-11-24-push.sql (shed_push device tokens), server/sql/2026-11-24-bots.sql (shed_profiles.bot; the computer players are 4 non-anonymous accounts Ace, Jack, Queenie, Kingsley the server made on first use), server/sql/2026-12-03-lockdown.sql (browsers lose every write grant and the reads they never use; blocks written only by the server).
- Vercel project prj_1CPlStcWsf3u0Hh8lLjv0CbWZW4Z, team team_L010Khha3QfqKwmIRHO0vNCb.
- Old live-test rows deleted 24 Nov (Matt said yes): 51 Test users, 20 tables. live-test.js now deletes its own users at the end with `delete_me`.

- Look (live 22 Nov, PR #2): royal blue #152f78; card-brand identity: S over a spade and H over a heart on a double-ended card with a double gold frame and the Shiphead suit (a spade with a heart set in it) in the centre (brand/mark.svg, brand/emblem.svg); Bodoni Moda Black for indices and wordmark, outlined. Header: white spade-and-heart + Bodoni wordmark. Favicon: the emblem. Card back: casino house back, royal blue, fine lattice, double gold frame, gold medallion with "SH" (src/ui/state.js SHIP_BACK, brand/back.svg); default 'shiphead', a saved 'red' default migrated once (settings.backV). Card faces: original court plates, crisp white stock, fine edge, bolder tabular indices, flat gold plate. Labels in sentence case, avatar in a disc, pot outline a soft inset ring. compare.js squashes case.
- Face-down follow-up (live 22 Nov, PR #4): after a face-down card goes on, the go stays open; tap another face-down card (everyone sees it turn): same rank and allowed, it goes on and you may try again; otherwise it goes into your hand and the go ends; or tap Done. Engine g.follow {pi, rank, count, last}, followDone; play and pickUp refused while open; effects apply when the go closes. CPU tries 35% of the time. Server action `done`, follow in the view, online replay of 'follow' events.
- Head to head (live 23 Nov, PR #6): counted on the server from shed_results, so both phones agree; the phone syncs on the game-over sheet and when the profile opens. Limit: several local profiles on one phone share one online record until accounts.
- Lower than (live 23 Nov, PR #7): "Lower than" (was "Seven lower than") picks its card like Skip and Invisible, default 7, never 2 or 10. Option `lowerRank`; codes keep the short form for 7 and carry the card otherwise; votes can move it ("Move Lower than to 6s"). No card moves onto one that a rule which is on already holds. Welcome card footer is a button that opens the full Rules tab.
- Pacing (live 23 Nov, PR #8, Matt's playtest 22 Nov): effects run 1.4x longer on Normal (Fast 0.7x); the table waits for a burn (2.2 s), pick-ups (1.3 s, 2.6 s for 10+ with the OUCH) and forced pick-ups; a CPU's face-down follow-up try is quick (0.65 s on a match); achievement toast sits at the top, clear of cards; invisible card lands showing itself, goes see-through to show the card beneath, then back; last-card reveal is one move, turning over slowly while it grows to the centre (about 3.3 s). "Invisible card" is the name everywhere (was "Transparent card" in the Rules tab and votes).

## In flight (not in main)
- `tap-queue` (6 Dec): fixes the quick second-card bug Matt caught. Cause: after your own move the table stayed busy for the whole effect (600 ms, 2.2 s for a burn, 1.3 s and up for pick-ups), and humanTap dropped any tap while busy, so after a burn, a skip or go again your next card did nothing. Now your own move's wait is a cuttable step (flow.js schedule(..., own) and hurryOwn): a tap on your cards runs it at once and plays, while the effect keeps playing; a card played during a burn sits on top of the burning pile. New tools/tap-drive.js (in verify) plays a 10 then taps the next card 150 ms later: fails on main, passes here. No engine or server change.
- `ten-on-seven` (6 Dec, Matt's ruling): a 10 can never be played on the lower-than card, in every mode; a 2 still can. Engine canPlayCard checks lower before letting a burn card through; src/reference.html mirrors it so compare.js stays a like-for-like baseline. Server handler handler-c9108cd343ad.mjs built in server/build/; deploy it after the merge (steps below) and run live-test.
- `polish-2` (PR #13, 3 to 4 Dec, Matt's playtest): Play one / Play both buttons; slow-motion final flip (rise face down 1.1 s, hold, slow turn 2.8 s, verdict 4.9 s, release 6 s); stinger lock reads "3 only" or "3 or 4 only" when the invisible card is on; direction arrow only shows when a reverse rule exists and 3+ players are in; face-down follow-up also opens after your last face-up card (same rank goes on, chain as far as it matches); defaults are Matt's house rules (invisible 4, skip 8, stinger 3, follow-up on) with a "House" preset; `?show` adds a strip of buttons that sets the table up for each new build. Server handler 8f2b9debfb13 (engine change).

## Launch push (from 4 Dec, Matt: "online within a week", full permission)
- 4 Dec: protection, iOS app project, live updates and computer players merged to main together (PR #11, which carries #9 and #10). Order of work: domain playshiphead.com, hello@ mailbox, Ltd company, Apple Developer, TestFlight, App Store.

- Recorded sound effects (4 Dec): public/sfx/*.mp3 (play, deal, burn, stung, pick, boom, heart, win, lose, rise), made once with ElevenLabs (about 370 credits on Matt's existing plan, no ongoing cost), trimmed and loudness-matched with ffmpeg, 148 KB in all. src/ui/audio.js loads them on the first sound and falls back to the synthesised tones until they load or if they can't (file:// test pages, offline first visit). skip, lock, again, ach, chat, bad, turn and verdict stay synthesised. ElevenLabs flow lWXC7TfUImLThqWorbeZ holds every take.

- App Store listing ready to paste: docs/APP_STORE.md (text, keywords, age rating, privacy label, review notes) and store/screenshots/6.9/ (six framed 1320x2868 shots from tools/store-shots.js).

## Shipped 4 Dec (were in flight)
- `protection`: abuse and cost protection, Delete my data in the profile, press and hold a name online to block or report, /privacy /terms /support pages, Turnstile hook (off until the site key is set in src/online-config.js), CSP allows Turnstile and Realtime wss. Server side is already live (v11 + SQL).
  Security sweep 3 Dec: npm audit 0 vulnerabilities; no secrets in the repo (only the publishable key); site headers strict (CSP, HSTS preload, frame-ancestors none); RLS on every table; `node tools/attack-test.js` plays a hostile signed-in browser against the live database (18 attacks: rename, take over a table, read hands, fake results, call internal functions, server ops on others' tables) and all are refused. Still open for launch: Turnstile on new accounts (needs Matt's site key), App Attest in the iOS app, Supabase and Vercel spend caps (Matt). The per-network limit trusts the first x-forwarded-for address, which a caller can fake; the per-user limits still hold.
- Table polish (#12) is in main: matching cards lift, tap to play multiples, invisible on skip, fireball burn, one STINGER. Its engine change is in every server build from here on.
- `ios` (merged 4 Dec): Capacitor 8 iOS project in ios/ (Swift Package Manager, no CocoaPods; iPhone only, portrait, iOS 16+), brand icon and splash, PrivacyInfo.xcprivacy, entitlements (push, associated domains, App Attest), src/ui/native.js (status bar, splash, invite links into the lobby, push opt-in after the first online game, notification taps open the table), APNs sender in server/entry.mjs, codemagic.yaml (tag `ios-*` builds and uploads to TestFlight), public/.well-known/apple-app-site-association (TEAMID placeholder). `npm run ios` builds and copies the web app into the iOS project.
- `realtime` (merged 4 Dec): Supabase Realtime channel on my own view rows (Net.watch, plain WebSocket) nudges the poll, polling drops to 4 s as a safety net; host can add computer players in the waiting room (they don't vote, they come to rematches); the computer moves one step per `nudge`, after the last move has played out on screen (1.1 to 3 s by effect); a person idle 90 s on their go has it played for them, after 3 the computer takes the seat; New mid-game offers Leave for good (computer takes the seat, you finish last). Live-tested 24 Nov.

## Decisions 6 Dec (UX playbook: https://claude.ai/artifact/Y8sNQ7RW8bEfGSG92mPRtp)
- Law added to CLAUDE.md: the player's own card play comes first; taps are never dropped. Open: confirm whether the quick second-card bug Matt caught is fixed; the pacing waits (burn 2.2 s, pick-ups 1.3/2.6 s) must not block the player's own next tap.
- Daily deal (already built in src/ui/daily.js and flow.js, head to head, seeded, CPU on normal) is the main share and streak feature. Changes agreed: rules become the base set (2 resets, Lower than 7, skip a go 8, 10 burns, four of a kind burns, ace high; no stinger, invisible, jokers or 8-steal); one counted attempt per day; computer moves must be deterministic from the seed so everyone faces the same game; ranking: any win beats any loss, then fewer turns, then fewer cards picked up, losses by fewer cards left; share "Shiphead Daily #N / Won in 14 turns, picked up 4 / Streak 9"; streak with one free miss a week; later: stats screen (turns distribution, percentile), monthly crowns calendar, past dailies to replay (not counted), countdown to the next deal, deals pre-screened by simulation.
- The post-game roast share card is dropped for now; sharing effort goes to the daily deal.
- Rematch: one button with a "same settings" tick box (untick to change settings before dealing).
- Fairness: bots only ever get the redacted view; after solo games a "Show hands" button reveals the bots' cards; settings line "Bots never see your cards. Difficulty changes how they think, not what they're dealt."; difficulty never changes silently.
- Skill placement: new players start on Easy; after about 5 solo games the game suggests a level openly (signal: placings plus how often the player's move matches the Hard bot's); player chooses. Post-game stat: strong plays and blunders.
- Online chat: reactions everywhere, free text only at private tables (live is reactions only).
- Real-time only (Matt, 6 Dec): no async turn-taking until Matt decides otherwise.
- Daily deal rules fixed (Matt, 6 Dec): standard rules always (2 resets, Lower than 7, skip a go 8, 10 burns but never on a 7, 2 goes on a 7, four of a kind burns, ace high); no 8-steal, stinger, invisible or jokers. The Wordle learnings in the UX playbook are the guide for the daily: replicate them.
- Saturday Stinger (Matt, 6 Dec): a separate weekly challenge on Saturdays, alongside the normal daily (like Quordle's weekly), same deal for everyone, standard rules plus stinger 3 and invisible 4, explained once on its start screen.
- Rule (Matt, 6 Dec): a 10 can never be played on a 7, in every mode. Engine currently allows it (canPlayCard lets burn and reset through before the lower check); fix on branch `ten-on-seven`.

## Decisions (22 Nov)
- No light mode. Appearance choices stay per player and on their own device (felt, card back, colour-blind deck). More table themes later as cosmetics.

## Next, in order
0. Abuse and cost protection: done in `protection` except the parts that need Matt: Supabase spend cap + Pro plan, Vercel spend management, Turnstile site key (then set `turnstile` in src/online-config.js and switch captcha on in Supabase Auth with the secret). App Attest comes with the iOS wrap.
   Limits (server/handler.js LIMITS): 120 requests/min per user, 600/min per network, 20 new tables/hour, 60 joins/hour, 10 reports/hour; max 3 hosted open tables, 8 unfinished seats.
   Reports land in public.shed_reports (reporter, target, name_seen, reason, code). Someone must read them: the policy pages promise a person does. Next: a daily email of new reports to Matt.
1. Matt buys domains; connect playshiphead.com to the Vercel project, switch the invite SITE constant and og URLs.
2. Head-to-head tally on the server: live 23 Nov (PR #6). Server request `h2h` {with:[uids]} gives {n,w,l,meRb,theyRb} per opponent from shed_results; the phone syncs on the game-over sheet and profile.
3. Computer players, leavers, forfeits: done in `realtime`.
4. Live updates: done in `realtime` (lobby still polls at 1.5 s; could move to Realtime too).
5. Report/block UI: done in `protection` (press and hold an opponent's name at an online table).
7. Accounts: anonymous first, Apple/Google offered at a moment of value (after the first online game).
8. Progression (XP, seasonal goals), share card, fairness signals.
9. Ads between games, cosmetics.
10. iOS wrap: built in `ios`. To ship: Matt's Apple Developer account; then (Claude) put the Team ID into apple-app-site-association, create the APNs key secrets (APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC=com.playshiphead.app) in Supabase, connect Codemagic, push tag ios-0.1.0 for the first TestFlight build. Haptics already call Capacitor Haptics (src/ui/audio.js). App Attest needs a small native plugin (next). Push for "your go" when someone is away is next after Realtime.
11. 4-player and tablet layout.

## Matt's own steps
Contact address on the policy pages is hello@playshiphead.com (tools/legal-pages.js), so it needs the domain and a mailbox or forward. Buy domains (playshiphead.com primary; shiphead.app, shiphead.co.uk as redirects). Trademark attorney: classes 9 and 41 in UK, EU, US (US SHIPHEAD marks exist for beer and clothing; check visual distance from Heads Up!). Apple Developer and Google Play enrolment. Real-device VoiceOver/TalkBack pass.

## Product decisions and rulings
- Brand: Shiphead. Logo: double-ended court card, SHIP court red #d4231b upright, HEAD royal blue upside down (live: #1b3d8f; branch visuals: #152f78). Wordmark Big Shoulders Display Black. Design system artifact: https://claude.ai/artifact/YZWDb14MRo5yqHdeEVfY13
- Look: dark + gold game UI on green baize, PokerStars-class finish without looking like a poker site. Crisp 2.5 px gold edges, no glows or endless pulses (exception: the final flip verdict). Buttons 10 px radius, 40 px high. Copy in sentence case, no full stops in headings, no emoji in sentences. unslop / frontend-design in polish mode only.
- First launch: no sign-in, no form, cards already dealt; the coach card shows the house rules as switches. Name only asked when going online.
- Defaults (Matt, 3 Dec): new players start on the House preset: Lower than 7, invisible 4, skip a go 8, stinger 3, four of a kind burns, face-down follow-up on. Choices are remembered per device and per web address (each Vercel preview is a new address, so previews start fresh).
- Rules: max 5 players. 2 resets, 10 burns, ace high always. A 10 never goes on the lower-than card; a 2 does (Matt, 6 Dec, every mode). Lower than on by default, on 7, card can be changed. Stinger plays on anything, only same rank or invisible follows, stingers burn on pickup. Invisible card plays on anything, a skip card included (Matt, 25 Nov; replaced the skip exception), and the card underneath still counts. Face-down follow-up: tap to try the next face-down card after one goes on, or after your last face-up card goes on (Matt, 4 Dec: four the same in a row is possible); a match goes on, a miss goes in your hand, or Done (Matt, 22 Nov; replaced the auto-turn seen only by the owner). Votes online: simple majority, host breaks ties.
- Final face-down flip: only when two players are left and the mover's only card is face-down. Heartbeat on both phones; about 6 s from tap to result: rises face down, holds, slow-motion turn (3 Dec). Real heartbeat haptics need the iPhone app (PR #10).
- Pairs: tap one card, matching cards lift with a bold gold frame and the fan opens round them; two buttons, Play one / Play both (Play all N); tapping the other card, the picked card again or the pile also plays (Matt, 3 Dec: the one-or-two choice must be obvious).
- Burn: fireball onto the pile, pile chars, crumbles to ash on its way to the burn pile (25 Nov, replaced cold water). Stinger: one STINGER in flame lettering over the pile for everyone, on play and on a sting (25 Nov).
- Online: reactions only (no free text); one-tap rematch; head to head shown on the game-over sheet, counted on the server so both phones agree.
- Loser is THE SHIPHEAD (Matt, 6 Dec; replaces "Rock Bottom", which is still in the code, the share text and daily.js: rename it). Business model: free, ads, cosmetic packs, subscription after 5 online games.
- Haptics: named patterns in src/ui/audio.js. iPhone web has none (Safari has no vibration API); real haptics come with the app wrap. No paid haptics SDK needed.
- Internal names kept on purpose: __ms, daily seed 'mouse-shed-', `shed` function and tables, repo and Vercel project names.
- "shed" goes in hidden App Store keywords (Google Play bans profanity in listings).

## How to deploy the edge function
1. `node tools/build-fn.js` makes dist/srv/handler-<sha>.mjs and dist/fn/remote-index.ts.
2. Copy dist/srv/handler-<sha>.mjs into server/build/ (remove old ones), commit, push.
3. `curl https://raw.githubusercontent.com/mattsayer17-sys/seven-lower-than/<commit>/server/build/handler-<sha>.mjs | cmp - dist/srv/handler-<sha>.mjs`
4. Supabase deploy_edge_function `shed` (project fmgyzabdkityfyakmqhg, verify_jwt true) with one file index.ts = server/entry.mjs importing the handler from that commit-pinned raw.githubusercontent URL. The Supabase bundler only allows Deno's default hosts, so not vercel.app.
5. `node tools/live-test.js 2`.

## Tech notes and gotchas
- verify = lint, node tests, build, build-fn, puppeteer drivers, compare.js vs src/reference.html (REWORD maps old names and deliberate copy changes). vote-drive, onboarding-drive and compare seed 42 can fail once under load; rerun alone.
- .gitignore ignores *.png except public/ and brand/.
- Don't call a remote's poll synchronously inside makeRemote. sheets.js renames the first h2 id. Reduced-motion @media blocks are single lines. names.js must stay ASCII (the server bundle must be ASCII). Cards are positioned with the translate/rotate/scale CSS properties, so card animations must use transform.
- GitHub from Claude sessions: REST only (`gh api`), GraphQL is blocked.
