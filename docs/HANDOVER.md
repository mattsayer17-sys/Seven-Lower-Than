# Shiphead: full handover (14 Dec 2026)

Written so that anyone (human or AI) who reads this file, docs/STATE.md, docs/APP_STORE.md and CLAUDE.md can take over the project without other context. Where this file and STATE.md disagree, STATE.md is newer for live facts; this file is newer for the lesson and the plan. Owner and decision-maker: Matt Sayer (Sayer Studios Ltd). Matt decides scope, merges and anything that spends money or changes what the public sees.

---

## 1. The product in one paragraph

Shiphead is an online card game, also known as Sh*thead or Shed (palace or karma at other tables). Goal: get rid of every card. The last player holding cards is the Shiphead. It plays 2 to 5 players against computer players or friends online by link, with no sign-up. Matt's differentiator is house rules: every table can switch rules on and off, save them as a code, and share them. The other differentiator is the Daily deal: the same deal for everyone, one counted go a day, shareable result and a streak. Live site: https://playshiphead.com (also shiphead.vercel.app). Free, no ads in the current build (ads are built but switched off, see section 9).

---

## 2. Where everything is

- Repo: github.com/mattsayer17-sys/Seven-Lower-Than. Local checkout used so far: /home/claude/seven-lower-than.
- Working branch: `ux-polish-round`, open PR #69 (not merged). Latest commit when this was written: the handover commit on top of 75d9695. Vercel preview: https://shiphead-git-ux-polish-round-mattsayer17-5269s-projects.vercel.app
- Main deploys straight to production. Merge only on Matt's word.
- Engine (rules, shared by Node and the browser): src/engine.js. Key functions: newGame, swap, startPlay, canPlayCard, play, pickUp, applyPlayedCards, afterPlay, followFlip, raceTap, playBlind, cpuChoose, cpuTurn. Rule effects are in makeRuleset (2 reset, 7 lower, 8 skip, 10 burn, pickup, stinger, transparent, redNext/blackNext, and others).
- Other shared modules: src/rules-meta, vote, room, table, presets, a11y, online, net, reactions, names, daily (seeded deal).
- UI (ES modules, bundled by tools/build.js into dist/index.html): src/ui. Notable files: tour.js (Learn lesson), render.js (table layout, card placement), flow.js (turn flow, CPU steps, animations), input.js (taps), header.js (caption buttons), home.js (opening), daily.js and dailyshow.js (Daily deal), feedback.js, ads.js (off), native.js (iOS wrap), welcome.js, tablerules.js. Styles: src/styles.css. Page shell: src/index.template.html.
- Server: server/handler.js (Supabase edge function `shed`), server/entry.mjs (edge function entry, APNs sender), server/table.js, server/sql/*.sql (applied migrations), server/build/ (built handler the function imports).
- Config: src/online-config.js (Turnstile site key, socialSignIn flag false), src/ads-config.js (enabled false).
- iOS: ios/ (Capacitor 8, Swift Package Manager, iPhone only, portrait, iOS 16+). codemagic.yaml (tag `ios-*` builds and uploads to TestFlight). public/.well-known/apple-app-site-association (Team ID filled in).
- Store material: docs/APP_STORE.md (every App Store Connect field, ready to paste), store/screenshots/6.9/ (1320 x 2868), tools/store-shots.js.
- Tester material: docs/TESTERS.md (posts and channels), public TestFlight link https://testflight.apple.com/join/6rm7fxVX (Friends group).
- Tests: test/*.test.js (node unit tests, around 250), tools/*-drive.js (puppeteer drives), tools/compare.js (behaviour vs src/reference.html), tools/attack-test.js (hostile client against the live database), tools/live-test.js (real server), tools/tutorial-audit.js and tools/tutorial-video.js (Learn lesson).
- Infrastructure: Supabase project fmgyzabdkityfyakmqhg (London, eu-west-2), edge function `shed` v20 (verify_jwt true). Vercel project `shiphead` (prj_1CPlStcWsf3u0Hh8lLjv0CbWZW4Z, team team_L010Khha3QfqKwmIRHO0vNCb). Cloudflare Turnstile widget for playshiphead.com. Apple Developer Team ID 96F8Q7PUN7 (individual account for now). Bundle ID com.playshiphead.app. SKU SHIPHEAD-IOS-1.
- Email: hello@, support@ and apple@playshiphead.com forward to Matt's Gmail (Forward Email free DNS plan; receive only, no sending).

Never put secrets in this repo or in chat: no APNs .p8 key or its contents, no passwords, no service-role keys, no API keys marked live. Publishable and public keys (like the Turnstile site key) are fine. Matt's personal details (home address, personal phone and email, date of birth) must not appear in any public file.

---

## 3. Process (CLAUDE.md is the authority)

1. Start: `git fetch origin`, read docs/STATE.md, run `npm run status`. If anything is unmerged or another PR is open, say so before touching it.
2. One branch per piece of work, named for it. Cut from the latest main. Open a PR early. Each branch gets a Vercel preview.
3. Fetch before pushing. Rebase on main rather than overwrite. Never force-push main.
4. Before reporting done: `npm run verify` must exit 0 (lint, node tests, build, build-fn, puppeteer drives, compare). About 6 to 7 minutes. Also run `node tools/tutorial-audit.js dist/index.html` when the lesson changes (expect PASS).
5. Look at it: screenshots for visual changes, a 390px check, and a real-phone check of several quick cards for anything touching taps.
6. Update docs/STATE.md (live state, in flight, next, decisions) and CHANGELOG.md (newest first, one dated plain-English line per change) in the same commit.
7. If the server handler changed, deploy it (steps in STATE.md "Deploy") and run `node tools/live-test.js 2`.
8. Delete the branch once merged. Merge only on Matt's word.
9. Write for the reader: answer first, short, no filler, no hedging, no em dashes, no AI-sounding copy. Copy is sentence case, no full stops in headings, no emoji in sentences.

Working rules from Matt that must not break:
- The player's own card play comes first. No animation, effect, popup or network wait may block or drop a tap on the player's cards. Taps made mid-animation are queued in order.
- Test several cards played quickly on a real phone before any merge that touches the table. Not being able to play a second card quickly is a bug.
- Every blocker comes with a concrete fix.
- Do not raise the legal clauses of Matt's Bacardi contract. Do not mention memory.
- Money, purchases, permanent deletes, and anything sent on Matt's behalf need his explicit yes first.

---

## 4. The game: rules as built

Setup and deal
- 2 to 5 players (max 5 online). A standard deal: 3 face-down, 3 face-up, and 3 in hand each. The rest is the draw pile.
- Setup swap: each player may swap any number of hand cards with their face-up cards, then press Lock in. Taps are free during setup.
- The first player is the one holding the lowest ranked card (startPlay). A game starts with an empty pile.
- Hand refills to 3 from the draw pile after each play. When the draw pile is empty, play goes: hand, then face-up, then face-down.

Playing
- Play the same rank or higher than the top card of the pile. Ace is high.
- Pairs: tap one card, matching cards lift with a gold frame. Play one or Play both (Play all N). Tapping the pile or the picked card also plays.
- Face-down cards are played blind: you choose one, it is turned over, and if it does not beat the pile you pick up the pile and the card with it.
- Face-down follow-up (standard, on by default): after a face-down card goes on, the go stays open. The player taps another face-down card to try it. A match goes on and the player may try again; otherwise they pick up the pile. It is never auto-played.
- Pickup: if no card can be played (or a face-down card fails), the player takes the whole pile into hand.

The standard rules (used by default and by the Daily deal)
- 2 resets: a 2 goes on anything, and the next card can be any rank.
- 7 means lower: the next player must play a 7 or lower. A 7 can go on a 7, and the next card must still be lower.
- 8 skips a go: the next player misses their go. In a two-player game every 8 comes back to the same player. Two 8s skip two players.
- 10 burns: the pile is removed from play and the burner goes again. A 10 can never be played on a 7 (the lower-than card), in any mode.
- Four of a kind burns the pile (fourBurns).
- Ace is high.

Advanced house-rule options (off by default for Daily and for new players)
- Lower than: the lower-than card is chosen by the table (default 7, never 2 or 10). Option `lowerRank`.
- Skip a go: card chosen by the table (default 8).
- Invisible card (transparent, default 4): plays on anything, including a skip card, and the card under it still counts.
- Stinger (default 3): plays on anything. Only the same rank or an invisible card goes on it. Stingers burn on pickup.
- Colour demands (redNext, blackNext) exist in the engine as options.
- Custom rules: rank power and effect overrides (validateCustom).

Ending
- First player to empty hand, face-up and face-down is out. The last player with cards is the Shiphead.
- Final face-down flip: when two players are left and the mover's only card is face-down, both phones show a heartbeat and a slow-motion turn (about 6 s from tap to result).
- Stalemate safety net for wild custom rules (checkStalemate).

Modes
- Solo vs computer at three levels (Easy, Medium, Hard). New players start on Easy and the game suggests a level after about 5 solo games. Bots only get the redacted view (they never see your cards). "Show hands" after a solo game reveals them.
- Learn: a one-screen rules card and a scripted lesson (section 6).
- Online by link: host makes a table, friends tap the link and sit down. Host decides the rules. Guests see the differences and tap Got it. A vote happens only when someone proposes a change (majority, host breaks ties). A computer player can fill a seat. A player idle 90 s on their go has it played for them; after 3 such turns the computer takes the seat. Leaving mid-game offers "Leave for good".
- Daily deal: see section 5.
- Saturday Stinger: a separate weekly challenge on Saturdays, same deal for everyone, standard rules plus stinger 3 and invisible 4, explained on its start screen.

Feel and pacing (Matt's playtest decisions)
- Effects run 1.4x longer on Normal (Fast 0.7x). The table waits for a burn (2.2 s) and for pick-ups (1.3 s, 2.6 s for 10 or more cards). A computer's face-down move plays on screen before the next move.
- Burn: a fireball onto the pile, the pile chars and crumbles to ash on its way to the burn pile.
- Stinger: STINGER in flame lettering over the pile for everyone.
- Symbols on special cards: the same symbol is used on the card, the rules card, the Daily rules and the caption. Final art for the symbols is still to come (ghost and bee emoji are temporary in places).
- No light mode. Brand colours: royal blue family and gold on dark navy, with green baize for the felt. Never pure black outside the felt.

---

## 5. The Daily deal (the main share and streak feature)

- Built in src/ui/daily.js, flow.js and dailyshow.js. Head to head, seeded, computer players on Medium only.
- Rules: the standard rules always. No stinger, invisible, jokers or 8-steal.
- One counted attempt per day. Day changes at midnight UTC. Daily #1 was 1 Dec 2026.
- Computer moves are deterministic from the seed, so everyone faces the same game.
- Ranking: any win beats any loss, then fewer turns, then fewer cards picked up. Losses rank by fewer cards left.
- Share text format: "Shiphead Daily #N / Won in 14 turns, picked up 4 / Streak 9".
- Profile stores dailyTry {day:1}; daily records {res, turns, picked, left}.
- The post-game roast share card is dropped. Sharing effort goes to the Daily.
- The Wordle learnings in the UX playbook (claude.ai artifact Y8sNQ7RW8bEfGSG92mPRtp) are the guide for the Daily. Replicate them.

---

## 6. The Learn lesson (what changed in PR 69)

The lesson is one scripted game on one table, built in src/ui/tour.js.
- `scriptDeal(g)` sets the empty pile, the hands, the face-up and face-down rows, and a fixed draw order. Refills take cards from the end of g.draw. The order is: 5D, 2H, 3H, 6S, QS, 10H, 9S, 7D.
- The player's hand starts as 10D, AS, 9C. Face-up starts as 3S, 4H, KS. The "Your best cards" caption swaps 10D and AS into the face-up row (the swap is done by the caption's action).
- The CPU's moves are queued in store.tour.cpu: pickup, 7C, 8D, 9C, 3C.
- `say(title, text, action)` shows the caption, plays its action (a card move) while it is read, then shows Continue. One Continue per caption.
- Captions in order: The goal; Your best cards; Any card (player plays 9C); CPU picks up; Any card (player plays 3S); 7 means lower (CPU plays 7C, then the player plays 4H in the same step); 8 skips a go (CPU plays 8D, then 9C on it); 2 resets (player plays 2H); CPU plays (CPU plays 3C on the 2); 10 burns (player plays 10H on the pile).
- Lesson moves are slower (body.slowlesson, css in src/styles.css, about 1.5 s).
- tools/tutorial-audit.js runs the real lesson in headless Chrome at 390x844 and checks each caption against the rules (52 cards, 3 in hand, 3 face-up, 3 face-down while the draw pile has cards, face-up and face-down cards in separate places). Last run: PASS, 10 captions, three times.
- Open lesson questions for Matt on his phone:
  1. The 8 example: CPU plays the 8, the player misses, the CPU plays a 9 on it. Matt's wording could also mean the player plays the 8. Change the script if he means that.
  2. The 10 burn: the audit does not capture the last frame. Check the pile clears on a phone and the player goes again.
  3. Pace: Continue timing and readability on a real phone.

---

## 7. Known challenges (honest list)

Product and rules
- The rules panel, the coach card and the Learn lesson must all say the same thing. Any rule change updates all three (the Daily rules, the rules card, the caption and the compare reference).
- New players need the first 30 seconds to be great: first card in hand fast, the first pickup and the first 10 landing. This is Matt's current focus.
- Sideways table mode on a 390pt-wide screen clips the bottom hand (open, also on main).
- 16-card overlap in the hand is only partly solved (the row split in render.js covers it). Check on a real phone with a big hand (tools/bighand-drive.js).
- Symbols: final art still to come.

Engineering
- compare.js uses src/reference.html and must be re-baselined whenever a deliberate rule or copy change lands (PR #48 changed the pairs rule and compare now fails on seed 2026 until re-baselined).
- Onboarding drive and vote drive flake under load (about 2 in 4 on onboarding). Rerun alone. Seed 42 compare can also fail once under load.
- Card animations must use transform (CSS translate, rotate, scale). Reduced-motion blocks are single lines. names.js must stay ASCII (the server bundle must be ASCII). Do not call a remote's poll synchronously inside makeRemote. sheets.js renames the first h2 id.
- GitHub from Claude sessions: REST only (`gh api`), GraphQL is blocked.
- Old TestFlight builds 2 to 6 cannot go online. Testers must update to build 7 or later.
- The 10-on-7 rule was fixed in the engine (canPlayCard returns false for a 10 on a lower-than card, because the lower check comes before the burn check). Keep it in every mode.

Store and identity (the slow parts)
- Apple sees the seller as Matthew Sayer (individual account). Making it Sayer Studios Ltd needs an organisation account transfer. This is slow. Decide whether 1.0 goes in under the individual account and move later.
- Matt's home address is still public through the Apple account and the Companies House registered office. Fix order: (1) registered office service address, (2) change the Ltd's registered office at Companies House (AD01) and use it as the director service address, (3) D-U-N-S for the Ltd at the new address, (4) move the Apple account to the organisation, (5) AdMob under a business account for the Ltd, (6) virtual UK number for trader information later.
- EU trader status: declared non-trader for the free, ad-free 1.0. Revisit when ads or purchases arrive (trader details would publish the address).
- Trademark: classes 9 and 41 in UK, EU and US. US SHIPHEAD marks exist for beer and clothing. Check visual distance from Heads Up! Matt's attorney to advise.

---

## 8. Current state of each track

Live and merged
- Opening: loading screens (Sayer Studios splash, then the Shiphead title card with a starting deal on felt, about 3 s), two-choice opening for returning players (src/ui/home.js). First-time players go straight into a dealt game with a cue.
- Online: realtime table (Supabase Realtime nudges, polls drop to 4 s as a safety net), head-to-head on the server, computer players, leave and forfeit, reactions only (no free text at public tables; free text at private tables), report and block (press and hold an opponent's name), profile delete ("Delete my data").
- Sign-in: anonymous first, Turnstile on new accounts (live since 8 Dec, Supabase captcha on). Google and Apple sign-in code exists behind socialSignIn: false in src/online-config.js (switch on later, after the first online game).
- Security: protection with rate limits (120 requests per minute per user, 600 per network, 20 new tables an hour, 60 joins an hour, 10 reports an hour; max 3 hosted open tables, 8 unfinished seats). Reports land in public.shed_reports. A daily email of new reports to Matt is planned.
- Feedback: header Feedback button and Profile "Send feedback", events to shed_events, ratings and text to shed_feedback. Read with SQL in the Supabase dashboard (exclude anon test rows).

In flight (none merged to main yet unless STATE.md says so)
- PR #69, branch ux-polish-round: Learn lesson as one game (section 6). Vercel preview Ready on the latest commit. Matt is testing on his phone.
- PR #59, ux-fixes (14 Dec, verify exit 0): pool rule (hand and face-up play together once the draw pile is finished), Play label keep fix, burn with no fall from above, symbol turns with the card, "You won" header. Open: sideways clipping, symbol art, real-phone checks.
- first-ten-seconds and first-run-start (12 Dec): steps 1 to 5 of the novice plan. Step 1 done (a new player is in a dealt game at once). Open: a novice on a real phone, one Play button, card sheet, Daily, offline and online review.
- PR #48 (draft, next-build): integration branch of many earlier branches. Pairs changed 11 Dec. Needs re-baselining of compare, and the real-phone test of several quick cards. Not merged.
- ten-on-seven: merged in engine behaviour (verify with the rules tests before closing).

Ads and Remove ads (built, switched off)
- Merged 8 Dec with src/ads-config.js enabled: false. Builds from main show no ads and no Remove ads.
- ads.js: breaks only on the solo end screen after Play again (before the deal, so card taps are never blocked). Clean start for 4 games, then at most one break every 3 solo games and 4 minutes apart. Never online and never Daily. Rewarded video gives 1 hour with no breaks.
- Remove ads: non-consumable com.playshiphead.app.removeads (£2.99), via @capgo/native-purchases, Restore in Profile. Created in App Store Connect with no price or localisation yet. The first in-app purchase must ship with a new version, so leave it off 1.0.
- Still needed for 1.1: AdMob account (decision pending: a business account for Sayer Studios Ltd is recommended over Matt's individual AdSense publisher), real AdMob ids in src/ads-config.js and ios/App/App/Info.plist (GADApplicationIdentifier), testing: false, app-ads.txt on playshiphead.com, Paid Apps Agreement (Matt), App Privacy answers for ads before 1.1 is submitted, then trader status switches to trader.

iOS wrap
- Built in `ios` (Capacitor 8). `npm run ios` builds and copies the web app into the iOS project.
- Haptics call Capacitor Haptics (src/ui/audio.js). Real heartbeat haptics need the iPhone app.
- Push notifications: APNs sender in server/entry.mjs, notification taps open the table. Push for "your go" when someone is away is next after Realtime.
- App Attest is not done (needs a small native plugin).

---

## 9. The route to the App Store (ordered)

Done
- Apple Developer Program approved (individual, Team ID 96F8Q7PUN7, renews 4 Dec 2027). Team ID is in the apple-app-site-association file.
- App record fields filled in App Store Connect: name Shiphead, subtitle "Shed card game, your rules" (30 characters, the maximum Apple accepted), bundle ID, SKU, categories (Games, Card; secondary Games, Board), price Free, availability 174 countries (mainland China left out), support, marketing and privacy URLs, description, keywords, age rating, App Privacy answers (tracking: no).
- Version 1.0 has build 8 approved for TestFlight in the Friends group. TestFlight public link: https://testflight.apple.com/join/6rm7fxVX
- Turnstile live. Privacy and terms pages name Sayer Studios Ltd.

Still to do, in order
1. APNs key into Supabase secrets: APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC=com.playshiphead.app. The .p8 goes through a private channel only, never chat or the repo. (Matt, or Claude with Matt's approval through the Supabase dashboard.)
2. Confirm the App Store Connect app record uses bundle ID com.playshiphead.app (APP_STORE.md checklist).
3. Connect Codemagic to the repo (Matt). Push tag `ios-0.1.0` from main, after the merges below, so it builds and uploads to TestFlight.
4. Merge PR #69 (after Matt's phone test) and any other branch Matt approves. Deploy the server handler only if it changed (STATE.md "Deploy" steps), then `node tools/live-test.js 2`.
5. Real-iPhone TestFlight check on the new build: haptics, invite link opens the table, a notification arrives, Delete my data works, several quick cards in a row, the Learn lesson end to end.
6. Add a "What to test" note on the build in App Store Connect (TestFlight feedback is collected there).
7. Upload the 6.9-inch screenshots (store/screenshots/6.9, regenerate with `npm run build && node tools/store-shots.js` if the UI changed). Paste the description, promotional text and keywords from APP_STORE.md. Matt publishes.
8. Answer App Privacy for the current build: add Usage Data (product interaction, analytics, not linked, no tracking) and feedback content, as STATE.md notes.
9. Decide the seller name (individual account for 1.0, or wait for the organisation transfer). Record the decision in STATE.md.
10. Paste the review notes from APP_STORE.md ("Sign-in information for App Review": no sign-in, solo works offline, how to try online with one device).
11. Matt clicks Add for Review, then Submit. Answer any reviewer questions within a day.

Tester growth (in parallel, TESTERS.md)
- Goal: 20 to 100 strangers playing real games, and 5 to 10 who send feedback.
- Channels in order: Apple Developer Forums (public TestFlight links), r/TestFlight (Matt posts, sidebar rules first), Airport (form currently broken), TesterBuddy and BetaBridge, r/cardgames (self-promo rules), WhatsApp via friends. BetaList claim expires 15 Dec.
- Post copy (A to D) is in docs/TESTERS.md. Use username ShipheadGame and hello@playshiphead.com, never Matt's personal details.
- Track: installs, sessions, crashes, top three complaints. Fix, push a build, and say "fixed what you told me" in the same threads.

---

## 10. Planned future builds (order to aim for)

1.0 (App Store): the store route above. Free, no ads, standard rules plus house-rule options, online by link, Daily deal, Learn lesson.
1.0.x (fixes): whatever the TestFlight and store reviewers find, plus the first-ten-seconds novice path if not done.
1.1: ads (section 8) and Remove ads, with the AdMob business account, privacy and trader updates.
Later:
- Progression (XP, seasonal goals), share card rebuilt on the Daily, fairness signals.
- Accounts: anonymous first, Apple or Google sign-in offered at a moment of value (after the first online game). Code exists behind a flag.
- Push for "your go" when someone is away.
- App Attest (native plugin), real VoiceOver and TalkBack pass.
- 4-player and tablet layout.
- Cosmetics: table themes, card backs (Matt likes the SH card backs), brand symbol final art.
- Android (Google Play enrolment), after iOS is stable.
- Daily email of new reports to Matt.

---

## 11. Brand and copy

- Name: Shiphead. Logo: a double-ended court card, SHIP in court red (#d4231b) upright and HEAD in royal blue (live #1b3d8f; branch #152f78) upside down. Wordmark Big Shoulders Display Black. Design-system artifact: https://claude.ai/artifact/YZWDb14MRo5yqHdeEVfY13
- Look: dark navy and gold game UI on green baize. Crisp 2.5 px gold edges, no glows or endless pulses (the final flip verdict is the exception). Buttons 10 px radius, 40 px high.
- Naming rule (Matt, 8 Dec): always tell people it is Sh*thead or Shed, the two names the game is known by. Written so it is not a swear word. Lead with both names in titles.
- Copy: sentence case. No em dashes. No AI-sounding copy.

---

## 12. Start-up checklist for the next session

1. `git fetch origin && git checkout ux-polish-round && git pull`
2. Read docs/STATE.md, this file and docs/APP_STORE.md.
3. `npm install`
4. `npm run build && node tools/tutorial-audit.js dist/index.html` (expect PASS, 10 captions)
5. `npm run verify` (expect exit 0; rerun any single flaky drive alone)
6. Ask Matt for his phone result on the Learn lesson before anything else, then for merge approval.
