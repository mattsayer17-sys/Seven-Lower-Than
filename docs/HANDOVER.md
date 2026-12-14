# Shiphead: handover (14 Dec 2026)

For whoever picks this up next (including OpenAI). Read this, then docs/STATE.md, then CLAUDE.md. CLAUDE.md is the working routine and is the authority on process.

## What the product is
Shiphead is an online card game (the card game "Shithead") for 2 to 4 players against bots or other people. Configurable house rules. Live site: https://playshiphead.com (also shiphead.vercel.app). The app is being prepared for the App Store under Sayer Studios Ltd (company 17621154). Owner: Matt Sayer (mattsayer17-sys on GitHub).

## Where the code is
- Repo: github.com/mattsayer17-sys/Seven-Lower-Than. Local checkout used so far: /home/claude/seven-lower-than.
- Engine (rules, shared Node and browser): src/engine.js (swap, play, pickUp, applyPlayedCards, afterPlay, canPlayCard). Rule effects are set in makeRuleset: 2 = reset, 10 = burn, 7 = lower (default), 8 = skip.
- UI (ES modules, bundled by tools/build.js into dist/index.html): src/ui. Styles: src/styles.css. Page shell: src/index.template.html.
- Learn lesson: src/ui/tour.js. See the lesson section below.
- Server: server/handler.js (Supabase edge function `shed`), server/table.js, server/sql/*.sql, server/build/.
- Tests: test/*.test.js (node), tools/*-drive.js (puppeteer), tools/compare.js (behaviour vs src/reference.html), tools/live-test.js (real server).

## Process (from CLAUDE.md, mandatory)
1. Start: `git fetch origin`, read docs/STATE.md, run `npm run status`. If anything is unmerged or another PR is open, say so before touching it.
2. One branch per piece of work. Open a PR early. Each branch gets a Vercel preview.
3. Before reporting done: `npm run verify` must exit 0 (about 6 to 7 minutes). Run the tests, look at the screens, record a clip for visual changes.
4. Update docs/STATE.md and CHANGELOG.md (newest first, plain English) in the same commit.
5. Never force-push main. Fetch before pushing. Rebase on main rather than overwrite.
6. Merge to main only when Matt says so. Main deploys straight to production.
7. If the server handler changed, deploy it (steps in docs/STATE.md) and run `node tools/live-test.js 2`.
8. Delete the branch once merged.

## Matt's rules (do not break)
- The player's own card play comes first. No animation, popup or network wait may block or drop a tap on the player's cards. Taps made mid-animation are queued.
- Test several cards played quickly on a real phone before merge.
- Replies start with "Matt". Answer first, short, no filler or hedging, no em dashes, no AI-sounding writing.
- Every blocker comes with a concrete fix.
- Do not raise the legal clauses in Matt's Bacardi contract.
- Never put the APNs .p8 key, its contents, passwords or API keys into chat, the repo or a doc. Use a private channel.
- Money, purchases, permanent deletes and anything sent on Matt's behalf need his explicit yes first.

## Current branch and PR
- Branch: ux-polish-round. Open PR: #69 (not merged). Latest commit at handover: 75d9695.
- Vercel preview for the branch: https://shiphead-git-ux-polish-round-mattsayer17-5269s-projects.vercel.app
- Vercel project: shiphead (prj_1CPlStcWsf3u0Hh8lLjv0CbWZW4Z, team team_L010Khha3QfqKwmIRHO0vNCb).
- Supabase project: fmgyzabdkityfyakmqhg (London). Edge function `shed` is live at v20.

## The Learn lesson (what changed in PR 69)
The lesson is one scripted game on one table. It is built in src/ui/tour.js:
- `scriptDeal(g)` sets the hands, the empty pile, face-up and face-down rows, and a fixed draw order. Refills take cards from the end of g.draw, so the order is: 5D, 2H, 3H, 6S, QS, 10H, 9S, 7D.
- Player starts with 9C, 3S, 4H in hand after swapping the 10D and AS into the face-up row (the swap is the "Your best cards" caption).
- The CPU's moves are queued in store.tour.cpu: pickup, 7C, 8D, 9C, 3C.
- `say(title, text, action)` shows a caption, plays the action (a card move) while it is read, then shows Continue. Each caption = one Continue press. Captions: The goal, Your best cards, Any card (9C), CPU picks up, Any card (3S), 7 means lower (CPU 7C, then the player's 4H in the same step), 8 skips a go (CPU 8D, then CPU 9C), 2 resets (player 2H), CPU plays (CPU 3C), 10 burns (player 10H).
- Card moves are slower in the lesson (body.slowlesson, css in src/styles.css).
- `tools/tutorial-audit.js` runs the real lesson in headless Chrome (390x844) and checks each caption against the rules (52 cards, 3 in hand, 3 face-up, 3 face-down while the draw pile has cards). Last run: PASS, 10 captions.
- Verify on 75d9695: exit 0.

Open questions on the lesson (Matt to confirm on his phone):
1. The 8 example: the CPU plays the 8, the player misses the go, and the CPU plays a 9 on it. Matt's wording could also mean the player plays the 8. Change the script if he means that.
2. The 10 burn: the audit does not capture the final frame. Check on a phone that the pile clears and the player goes again.
3. Real-phone check that the Continue presses feel right and the moves are readable.

## Other work in flight (see docs/STATE.md for detail)
- ux-fixes: PR #59 (14 Dec, verify exit 0). Open: sideways-mode clipping on 390pt-wide screens; symbol style not yet rendered; real-phone checks.
- first-ten-seconds and first-run-start: a novice on a real phone has not been tested. Steps 2 to 5 of the plan are not done (card sheet, one Play button, novice test, Daily, offline and online review).
- next-build: draft PR #48. Not merged. Pairs rule changed 11 Dec; tools/compare.js must be re-baselined once Matt approves.
- Store: docs/APP_STORE.md and docs/TESTERS.md. TestFlight build 17 must not be built until Matt has tested the preview.

## Known issues and flakes
- The onboarding drive flakes (about 2 in 4 on both main and branch). It is a timing flake, not a regression, as recorded in STATE.md.
- Verify can flake on the vote drive on timing. A rerun passed.

## Start-up checklist for the next session
1. `git fetch origin && git checkout ux-polish-round && git pull`
2. Read docs/STATE.md and this file.
3. `npm install`
4. `npm run build && node tools/tutorial-audit.js dist/index.html` (expect PASS)
5. `npm run verify` (expect exit 0)
6. Ask Matt for his phone result on the Learn lesson before anything else.
