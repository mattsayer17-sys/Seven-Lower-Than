- Corrected the play order for blind and race actions. Labelled the draw and burned stacks and tested optional matching plays across the hand and face-up cards (#75).
- Added a visual How to play guide that follows table rules (#74).
- Hardened the home screen, practice swap and last-card reveal. Added browser and simulator checks (#73).
- Recorded build 19 provenance and made the rank audit tolerate Windows line endings.
- Updated the iOS privacy manifest, account deletion wording and six App Store screenshot drafts.
- Separated scrolling game settings from fixed actions, compacted Daily Deal, added Daily layout tests and verified the Supabase v28 packaging migration.
- Security pass: verified identity at the edge, bounded requests, restricted backup fields, staged client assets separately, updated build dependencies and added redacted release scanning.
- Unified Daily and regular win, safe and loss screens with nautical artwork. Distinguished practice results from the counted Daily score.
- Fixed Daily Deal alignment, Finish layout, tutorial burn example and flip/discard continuity. Added a one-time single-card shortcut tip.
- 2026-12-15: On-table tutorial narration, shared burn and final blind flip, native heartbeat bridge, swap and lock feedback, web and installed app links.
- 2026-12-15: Added a debug simulator check to the signed iOS workflow. Updated reviewer instructions, Daily disclosure and privacy review checklist.
- 2026-12-15: Added iPhone Home Screen launch metadata, safe areas for menus and full-height felt. Added tools/iphone-layout.js for six phone sizes plus a browser viewport.
- 2026-12-15: Refreshed launch, home, deck art, swap guidance, setup, profile, Daily and results. Isolated preview scores and analytics. See docs/PRODUCT_REVIEW.md.
- 2026-12-15: The opening artwork advances automatically without a start prompt. Learn uses action cards, swap arrows and a padlock on each face-up card.
- 2026-12-15: Shared codes restore moved skip and invisible ranks correctly. Stinger hints cover multiple invisible ranks.
- 2026-12-15: The rules card distinguishes a reset from a burn. Stinger hints now show the invisible rank only when enabled.
- 2026-12-15: The lowest ordinary card opens play. Matching face-up cards can join the last hand cards after the deck runs out. Learn shows a fourth Queen clearing the pile and a missed blind follow-up.
- 2026-12-15: The tutorial gives the table 16 more pixels of height on most phones.
- 2026-12-14: Learn shows the deal, swaps, lock-in and a full finish with larger player cards on short screens and pause controls.
- 2026-12-14: lesson starts with an empty pile; the 7 caption plays the player's lower card (4) in the same step.
- 2026-12-14: lesson is one game: one deal, one draw order, the rules shown in turn (pickup, 7 lower, 8 skip then a 9, 2 reset, 10 burn and go again). The 10 burns a real pile.
- 2026-12-13: lesson captions shortened (goal and swap); card moves are slower (about 1.5 s) so each move can be followed.
- 2026-12-13: lesson restructured: each caption plays its own card move while it is read (no tap needed), and Continue appears only after the move. The separate Lock in caption is gone; the swap is one caption. tools/tutorial-audit.js passes 3 reviews; npm run verify exit 0.
- 2026-12-13: lesson: face-down cards keep their own places (stale position reused from the last hand caused a missing face-down card); auto moves are slower and smoother; audit checks the face-down cards on screen. Passed 10 reviews.
- 2026-12-13: lesson moves play themselves after Continue (no taps needed); the swap is shown; captions describe the move; the real game's swap hint no longer says 'One swap only'.
- 2026-12-13: tools/tutorial-audit.js passes 3 reviews plus a run with no test clicks.
- 2026-12-13: lesson fix: the example hands no longer overlap their face-up cards (stale slot positions were reused). tools/tutorial-audit.js checks every lesson caption against the rules (52 cards, 3 in hand, 3 face-up, 3 face-down while the draw pile has cards); passed 3 runs.
- 2026-12-13: opening title card: original tagline restored; a real game frame sits behind the card instead of a plain green felt.
- 2026-12-13: tools/tutorial-video.js records the Learn lesson as an MP4 (phone size, paced to caption reading time).
- 2026-12-13: opening title card: one-line tagline ("Get rid of your cards first.") and a "Tap to start" prompt; replaces the longer tagline.
- 2026-12-13: lesson swap wording says swap as many times as you like, then Lock in.
- 2026-12-13: lesson swap wording now matches the game: swap as many times as you like, then Lock in (engine unchanged).
- 2026-12-13: lesson swap step: any of the 3 face-up cards can be swapped, then press Lock in (Lock in button shown for that step only), so the 2, 7, 8 and 10 examples are reached.
- 2026-12-13: lesson goal now states the draw rule: keep 3 cards in hand, then hand, face-up, face-down once the draw pile is empty.
- 2026-12-13: lesson captions no longer run on a timer; each waits for Continue. The swap-first caption has no timer. Skip is now labelled Skip lesson.
- 2026-12-13: Daily Deal ranking and turn chart only appear from 10 players, so three players no longer show "Better than 0%".
- 2026-12-13: invisible cards now loop 2 s see-through, then 2 s solid, so the card underneath is easy to read.
- 2026-12-13: lesson rewritten: goal stated first, CPU named as CPU, 2 resets, 7 means lower, 8 skips a go, Ace is high, 10 burns, one caption per rule.
- 13 Dec: in the lesson's first hand, the player now makes the swap: tap a face-up card, then a hand card, and the lesson continues once it is done.
- 2026-12-13: Standard rules card and Daily rules list now say "Ace is high" (was "A is high").
- 13 Dec: the lesson deals three face-up and three face-down cards each, shows the swap first, then plays the three example hands.
- 13 Dec: the lesson replaces any standard rule card left behind the home sheet, so Learn starts the lesson's own rule card and then the three example hands.
- 13 Dec: each loading screen now stays 3 s from when it first appears, not from page load, so a slow start no longer cuts them short.
- 13 Dec: the Sayer Studios screen has its own dark wordmark, and the Shiphead title card shows a fanned hand in the game's card backs.
- 14 Dec: the title card now reads "The home of sh**head / SHED online" and uses the in-game card backs and faces and the game wordmark. Each loading screen stays 3 s.
- 14 Dec: edge function shed v23 deployed (handler 15d64fb6c45d, pinned to commit 321783371d13). It now accepts plays that mix hand and face-up cards once the draw pile is empty, which the app already sends. Live test not run (service key not in session).
- 14 Dec: a guest at an online table no longer sees the host's invite block (WhatsApp, Share, Copy, QR); the rules stay folded.
- 14 Dec: the opening is one short lesson. Home is the first screen, with "New to Shiphead? Learn in 30 s" as the first choice, then Daily Deal and Play a game.
- 14 Dec: the lesson shows the rule card (the magic cards) first, then plays three example hands: equal or higher with 10 burns, 7 lower and 8 skips a go, and ace is high. You tap each card and press Play; the computer's moves are scripted.
- 14 Dec: Skip, or X on the rule card, ends the lesson and opens home. Finishing it also opens home.
- 14 Dec: the loading screens are simpler: the Sayer Studios splash stays 3 s, then the Shiphead title card stays 3 s with one line, "Get rid of all your cards first."
- 14 Dec: the old long tutorial is gone; every "show me" entry (offer, Setup, welcome sheet, primer) now runs the short lesson.
- 14 Dec: first launch shows one card, "New to Shiphead?", with Show me (30 s) and an X. X dismisses it for good and opens the Daily Deal or Play choices; the card never returns.
- 14 Dec: once the draw pile is finished, hand and face-up cards of one rank play together (Tali's four kings go out in one play). Online replays bind each card from its own zone.
- 14 Dec: the Play button says "keep" only for a multi-card play with cards left back (Play 2 Qs, keep 1). A single card reads "Play Q".
- 14 Dec: the burn no longer drops a fireball from above. The pile catches fire where it sits and flames rise off the cards.
- 14 Dec: the symbol on a card turns with the card face, no longer vanishes early in the slow-motion final flip.
- 14 Dec: the win heading reads "You won." (was "You're out first!").
- 14 Dec: CPU levels: Normal makes a random legal play 10% of the time (was 12%). Hard keeps its 2s back for the endgame unless an opponent is near going out.
- 14 Dec: tap drive checks that taps are not dropped; a new quick-tap drive checks a pair lift then Play.
- 13 Dec: opening loading screens: Sayer Studios splash, then the Shiphead title card with the starting deal on felt (3 face-down, 3 face-up, 2 in hand). Shown for about 3 seconds on launch, skipped in tests.
- 13 Dec: returning players open to two choices, Today's Daily Deal or Play a game, with How to play as a link. First-time players keep the welcome card.
- 13 Dec: special-card symbols now sit on the navy seal (navy disc, brass ring) as chosen, not the old brass disc.
- 13 Dec: special-card symbols redrawn: stinger is a steel sting with a red edge and wings behind the body, skip is a music-style skip, the invisible card is a brass dotted face. Flame on 10 and stacked cards on four of a kind unchanged.
- 13 Dec: a special symbol never shows on a face-down card, including while cards flip or shuffle.
- 13 Dec: a tap made while an animation plays on your go is now queued and played when it ends, instead of being dropped. Taps wait in order, one per animation (the law: taps queued, not lost).
- 13 Dec: sideways table: the cards shrink on a short screen so the whole hand fits (was clipped at the bottom).
- 13 Dec: the Daily Deal sheet no longer opens by itself on launch; Daily stays in the header.
- 13 Dec: four of a kind burns shows its own stacked-cards symbol; the flame stays on the 10.
- 13 Dec: Daily Deal sheet fits the phone. The rules scroll inside it and Play today's deal and Not now stay on screen. Each symbol sits in its own column at the right of its row.
- 13 Dec: standard rules card lists ace high and four of a kind burns. The 'Find these any time under ⓘ' hint is easier to read.
- 13 Dec: game screen is locked to the phone. The page no longer pans left or right or bounces; only sheets scroll, inside themselves.
- 13 Dec: profile sheet: close (×) in the header instead of Done at the bottom; labels Players, Your name (Save name), Avatar, Played, Won, Shiphead; one 'Add a player' box; achievements grouped as Unlocked and To unlock.
- 13 Dec: Settings icon in the header on every phone (it replaces the sound button that was hidden under 440pt). Settings has Sound, Show hints, Sideways table, How to play and Send feedback. The feedback button left the header to make room.
- 12 Dec: first launch starts the game at once. One line on the felt ("Get rid of all your cards. Tap a glowing card, then Play", with Show me) replaces the played-before question. The question (Deal me in or Teach me) appears once, after your first game is counted. Profiles from before this change are never asked.
- 12 Dec: Walkthrough (Teach me) is now played by you: tap the glowing card, then Play, with no Continue buttons between moves; only the glowing card takes a tap in the lesson, and a nudge appears after 20 seconds. The caption sits below the header.
- 12 Dec: This table (the i) has Card reminders and Sound switches, the same as Setup, so they can be turned off mid-game. The Sound switch is there on phones where the header button is hidden.
- 12 Dec: Continue with Google and Continue with Apple on the save-progress screen. Opens the provider in the system browser on iPhone and comes back through com.playshiphead.app://callback; the account is linked to this phone's anonymous account so progress stays.
- 12 Dec: symbols show only on the special cards in use: 2, 7, 8 and 10 in standard, and stinger or invisible when a table has them. The ace has no symbol (the ace symbol was added and reverted the same day).
- 12 Dec: the rules card shows at the start of every game, the Daily included, with the symbol for each special card and any house changes under it. It replaces the opening card when a game is dealt.
- 12 Dec: every special card has a symbol: reverse, again, pickup, red next and black next were missing and now have one. The same symbol is on the card, the rules card, the Daily rules and the caption.
- 12 Dec: a one-line caption with its symbol appears the first time each special card lands in a game, standard ones too (2, 7, 8, 10), not only house rules.
- 12 Dec: the empty pile says "Play here" and the draw pile says how many cards are left ("Draw: 34 left").
- 12 Dec: the header fits a 375 to 414pt phone (checked at 360 to 414); Sound moved to Setup on phones under 440pt wide and the Daily label hides under 370pt. Tools/daily-drive.js allows the symbol in the Daily rules text.
- 12 Dec: Google and Apple sign-in groundwork in src/net.js: oauthUrl links a provider to the anonymous account on this phone (so head to head and streaks stay with it) or signs in to an existing one; finishOAuth reads the tokens the provider returns. Off until socialSignIn is set true in src/online-config.js (no buttons yet).
- 12 Dec: the rules sheet (This table) is visual: three steps, special cards as card tiles with their symbols, the rank order as chips, shorter pairs and face-down text.
- 12 Dec: card faces never show through the back (visibility guard), so symbols don't flash while cards are dealt face down.
- 12 Dec: rule badges (2 reset, 7 lower, 8 skip, 10 burn) are brass discs, distinct from the navy card back.
- 12 Dec: a burn by four of a kind shows "4 OF A KIND" and says so in the log.
- 12 Dec: the burn pile is no longer faded; its cards sit in a tighter stack.
- 12 Dec: big-hand layout check (tools/bighand-drive.js) now suppresses the Daily prompt like the other drivers; it had been failing at random when the prompt covered the hand.
- 12 Dec: live-test accounts are confirmed through the service-role key path; compare reference re-baselined to the approved race and pair rules (src/reference.html = current build).
- 12 Dec: online hidden-miss (a face-down try by another player) is counted apart from resyncs, so live test and online drive can tell them apart.
- 12 Dec: Daily rules are a grid with no lines: each special card on the left going down, what it does on the right.
- 12 Dec: last-card moment no longer holds other players' moves on the server; the last card commits at once and a late tap gets a quiet "Too late, they were first".
- 12 Dec: Play friends button on the home card. Daily rules are locked in Setup while a Daily is on the table.
- 12 Dec: server handler build d0af7cf9 deployed as edge function shed v22.
- 12 Dec: the rules button works on the home screen too, opening How to play. The rules sheet explains pairs and face-down tries and the race.
- 12 Dec: the race tap works on the phone: tap a legal face-down card while another player's try is open. The computer no longer stops a try with Done.
- 12 Dec: face-down race (engine and server): while a face-down try is open, any other player may tap a legal face-down card; it stops the try. Missed tries are hidden from other players. No Done button: the try runs until it misses.
- 12 Dec: race cue: a quiet dashed outline on my face-down cards while a try is open. Rules text updated.
- 12 Dec: last-card slow motion is presentation only. It no longer holds online updates, and it only queues your own taps during your own go, so other players are never blocked while it plays.
- 12 Dec: the Daily is offered once a day on first open, as a card with an X. Once closed it stays out of the way until the next day. It stays in the header button and the home card.
- 12 Dec: the Daily shows its date (e.g. Sat 12 Dec) instead of a number everywhere it appeared.
- 12 Dec: the Daily bar is a strip above the table, not a float over it, so it no longer covers names and table controls. The Normal game button from 11 Dec was removed (not needed).
- 11 Dec: pairs: the Play button says what stays in hand (Play 2 queens, keep 1), and the hint reads "Tap a card to keep it back. Play sends the rest." Chosen after checking how Board Game Arena and Material handle selection: tap to toggle, a visible count, one confirm.
- 11 Dec: iPhone app: new native ShipNative plugin (AppDelegate.swift). The audio session is set to playback so card sounds play through the silent switch. The heartbeat (last-card moments, pick-ups) is a Core Haptics lub-dub, two firm taps with a rumble under each, instead of the buzz. Needs a TestFlight check on a real iPhone.
- 11 Dec: pairs: tap a lifted card to keep it back, so you can play 1, 2, 3 or all of a rank from four; one Play button sends whatever is lifted (the Play all and Just one buttons are gone). tools/pair-drive.js updated to the new rule.
- 11 Dec: tutorial cards (the opening card and the rules card) now sit below the iPhone status bar and notch, so their top lines are no longer cut off (reported by Tom on an iPhone 15).
- 11 Dec: next-build (PR #48, draft): card symbols on the face (10 flame, 7 down arrow, 2 reset, 3 stinger, 4 invisible, 8 skip), drawn only when the table's rules use that effect; Sideways table setting (Setup > Look and feel) turns the table to landscape, and holds it sideways on a phone kept upright; the Daily clears the opening card and house-rule cards so no editable rules sit under its intro; tools/symbols-shot.js takes the review screenshots. Merged: ten-on-seven, ux-decisions, rules-ux, ux-polish, visual-polish, launch-fixes, launch-review, daily-v2, play-feel, server-freeze.
# Changelog

- 10 Dec: Daily Deal modal simplified (one kicker, streak and next-deal tiles, "Same rules for everyone", "Play today's deal" button); header Daily button has a visible label; swap-phase line says what to tap; Feedback modal lint fix (showModal to show).

Newest first. One line per change. Every session adds its lines here in the same commit as the work.

## 2026-12-09
- Feedback: a Feedback button now sits in the header, next to Profile, so testers can send a note from any screen. The form also shows hello@playshiphead.com as an email fallback.
- Pairs: the first tap on any card of a pair (or more) lifts them all, a second tap plays them all, "Just one" keeps the rest. It used to depend on which card you tapped first.
- Last-card moments can't be skipped by a tap any more. A tap on your cards during one is kept and played when it's your go.
- The final face-down card turns over sooner and quicker (about 4 s in all, was 6 s).
- Haptics: the heartbeat is a lub-dub rumble, every player feels a 10+ pick-up, and every phone vibrates for 5 seconds at game over.
- The hand stays in one row longer (slightly smaller cards) before it splits into rows.
- Daily Deal overhaul: its own tile on the opening card and setup, a header button with a dot, an intro with the locked rules, a title card, a turn counter, and a Wordle-style result with your global rank, a histogram and today's top 10.
- Global Daily Deal leaderboard on the server (shed_daily, shed_daily_board).
- Opponent card counts read "3 cards", not a bare 3 next to the name.
- The Daily is now at the top of the opening card (Play, or Share once played). Matt could not find it.
- Rock Bottom renamed everywhere players see it: the loser is now "the Shiphead" (decided 6 Dec, missed in the build).

## 2026-12-08
- Tester feedback: after-game "How was that game?" (one tap, optional text, from the 2nd game, at most once a day and 6 times in all), Send feedback in Profile, and anonymous play counts (open, start, finish, quit part-way, share). New tables shed_events and shed_feedback (insert only). Privacy page updated.
- Copy rule: always name the game as Sh*thead or Shed (asterisk, never the swear word). App Store description and promotional text, BetaList listing and tester posts updated.
- Privacy and terms pages now name Sayer Studios Ltd (company 17621154) instead of Matt personally. App Store copyright set to Sayer Studios Ltd.
- Ads merged but switched off (ads-config enabled:false) so builds from main show no ads until 1.1.
- Tester post live on the Apple Developer Forums (awaiting moderation); BetaList submission created, waiting for Matt to claim and pick a plan.
- Ads and Remove ads built for the iPhone app (branch ads, not live): breaks only between solo games after Play again, a clean start of 4 games, at most one break every 3 games and 4 minutes apart, never in friends games or the Daily, an optional video for an hour with no breaks, Remove ads as a one-off purchase with Restore in Profile, Google consent then Apple's tracking question, ads capped at a family rating. Uses Google test ads until the AdMob account exists.
- EU trader status declared: not a trader (free app, no ads yet), so no address is shown.
- Privacy answers published and public TestFlight link created (testflight.apple.com/join/6rm7fxVX).
- App Store Connect filled in: listing text, keywords, URLs, 6 screenshots (1206x2622 copies in store/screenshots/6.3), subtitle, Games > Card and Board, content rights, age rating (4+), price free, 174 countries (China mainland left out: it needs a security assessment and AIGC filing), privacy answers, review notes and contact, build 8 attached; build 8 added to the Friends TestFlight group.
- Big hands lay out in up to three rows so every card keeps a thumb-sized tap target (checked at 320, 375 and 390 wide, 14 to 24 cards).
- Daily deal: one counted go a day, replays are practice, Daily #N, cards picked up on the result, streak forgives one missed day a week, share uses the phone's share sheet, countdown to the next deal.
- Daily start hides the house-rules card; text links are gold and underlined; Faster game label.
- App Store screenshots redone in the navy and gold brand; the stinger shot replaced by the house-rules screen.
- 8 Dec: Turnstile captcha switched on in Supabase. Build 7 passed on Matt's iPhone (Connecting… about 1 s); sign-ups without the check are now refused.

## 2026-12-07
- 7 Dec: Make a table and Join show Connecting… and ignore repeat taps (13 taps in the app made 13 tables). The check page can now be framed by the iPhone app (frame-ancestors * does not cover app addresses, so it was blocked and every app sign-in waited the full 20 seconds).
- 7 Dec: iPhone app: the Turnstile check hung in the app (Make a table did nothing in TestFlight build 5). The app now runs the check in a small frame of playshiphead.com/ts, and any check that gets no answer in 20 seconds lets sign-in carry on without it.
- 7 Dec: Turnstile bot check turned on in the app (invisible for most players, only when an online account is first made). If the check fails, sign-in carries on without it, so it can never block play before Supabase captcha is switched on.
- 7 Dec: #31 merged. Save your progress and the new Profile icon are live.

## 2026-12-06
- 7 Dec: Profile button is now a person icon at the far right of the top bar (it showed your avatar, which read as a random heart).
- 6 Dec: Email sender set up (Resend on playshiphead.com, Supabase SMTP, code-style sign-in emails). Save your progress switched on.
- 6 Dec: #29 and #30 merged. Server v20 deployed with the save-progress ops and the new tables; Save your progress stays hidden until the email sender is set up.
- 6 Dec: New brand: two-tone Shiphead wordmark (brass Ship, bone head), SH monogram app icon, navy card back with the SH monogram, new splash and share image. The iPhone app icon was missing from the repo; added.
- 6 Dec: Save your progress (optional email with a 6-digit code, marketing only with a ticked box, progress backed up after each game and restored on a new phone). Waiting on Matt's merge; needs an email sender before it can go live.
- 6 Dec: Decisions recorded: daily deal on Medium only, real-time only, no sound swaps, logo direction reset (no tall P).
- 6 Dec: Online speed (#28) merged and server v19 deployed. A move takes about 0.45s on the server (was 1.1s); live test passed.
- Online feels quicker: the game server always runs in London next to the database (a move took 1.1 s from far away, 0.6 s pinned), the server reads the table, seats and game in one go and checks both rate limits at once, it no longer asks the sign-in service again on every move, and phones fetch the new state straight away after a move or a nudge instead of waiting 200 ms.
- Big hands on small phones go into two rows, so every card shows its corner and is wide enough to tap (a 16-card hand used to leave 33pt per card and taps hit the neighbour). Your name plate and the chat button move up with it.
- Online: older apps are asked to update instead of offering moves the server would refuse (server checks the app's version); the per-network limit is raised for mobile networks that share one address.
- Face-down follow-up is part of the standard rules: after a face-down card you can tap your next one to try it. It is never played for you.
- Move hints can be switched off mid-game from the i button (and in Look and feel); "Your turn" always shows.
- Look and feel: "Sound" no longer claims haptics (haptics has its own switch); "Game speed" and "Card effects: Full, Short, Off" no longer read like two speed controls.
- After a solo game, Show hands lists the cards the computer players were holding.
- Avatars and the name dice are drawn (suits, crown, anchor) instead of emoji; saved avatars carry over.
- iPhone app: real Apple Team ID in the invite-link file and the Xcode project, so invite links can open the app.
- Privacy, Terms and Help pages: navy and gold to match the game, name who runs Shiphead, cover the iPhone app, and the Help page now lists the standard rules, how online house rules work and where the i button is.
- The standard rules are now the default for everyone: 2 resets, 7 lower than (a 7 can go on a 7), 8 skips a go (two 8s skip two; with 2 players it comes back to you), 10 burns except on a 7, ace high, four of a kind burns. Stinger, invisible card and face-down follow-up are house rules a player switches on. Settings already saved on a device are kept.
- Launch review fixes: the game now keeps clear of the iPhone clock, notch and home bar; Privacy, Terms and Help open the real pages from inside the app; the Help page matches the current buttons; the walkthrough no longer teaches wrong rules (aces beat Kings); the daily deal uses the standard rules including skip a go on 8; new players see the Standard preset and start against Easy computer players; the practice vote uses computer players' names, not real ones; header buttons are easier to tap; secondary text on the felt, locked achievements and placeholders are easier to read; clearer turn lines ("Play an A, a 2 or a 10").
- Setup: "Table rules vote, Preview with pretend friends" now reads "Practise a rules vote", explaining it is a practice round before playing friends online.
- Fixed: a first online visit made two anonymous accounts at once, and about 1 in 10 times the table was refused with "Pick a name first". One sign-in at a time now.
- Two players acting at the same moment (both locking in) no longer shows "Out of date, try again"; the move is sent again automatically.
- Online tables always have 5 seats; the host starts when everyone is in. A table used to take its size from the computer game's player count (2 by default), so a third friend was turned away. The player count is hidden in online setup.
- Design review against Matt's saved design posts (Impeccable, Emil Kowalski, Taste skill): header stats use drawn trophy and last-place icons instead of emoji; text selection, typing caret and scrollbars now take the brand gold; buttons get hover feedback on laptops only (hover gated to real mouse pointers).

- Online server updated so a 10 can't go on a 7 in online games either.
- Fixed: after a burn, a skip or a go again, your next card plays the moment you tap it instead of being ignored while the effect finishes.
- A 10 can no longer be played on a 7 (or whichever card is set as Lower than); a 2 still can.
- New working rule: the player's own card play comes first in every build, and taps on your cards are never dropped.
- Daily deal rules fixed to the standard game, Saturday Stinger weekly challenge planned, real-time play only for now.
- Product decisions recorded: the loser becomes THE SHIPHEAD, the daily deal becomes the main streak and share feature on fixed base rules, rematch keeps or changes settings, and visible fairness for computer players.
- Navy and gold everywhere outside the felt: the black header, sheets and buttons are now the brand's royal blue family (no pure black), with text contrast measured.
- First launch asks one question: played before? "Deal me in" shows your house rules; "Teach me (1 min)" walks a new player through the standard game on the felt, no Setup screens.
- New players start on the standard rules (2 resets, 7 lower than, 8 skip a go, 10 burns, ace high); stinger, invisible card and the rest are advanced add-ons.
- A table with house rules shows a small card at the deal listing only what differs from standard; Got it shrinks it into a new ⓘ at the top right, which opens this table's rules with house rules tagged.
- The first time a house-rule card lands in a game, one line by the pile says what it does for about two seconds. No tap needed; switch it off in Setup under House rule reminders.
- Online: the host picks My rules or Standard when making a table; guests see the differences from standard in gold as they sit down, with one Got it; a vote only happens if someone taps Suggest a change.
- New Standard preset (Miss a go folded into it).

## 2026-12-04
- Real recorded sound effects for card plays, dealing, burns, stingers, pick-ups, the bomb, the heartbeat, the final flip, winning and losing (the old tones stay as a fallback).
- App Store listing written (text, keywords, age rating and privacy answers) with six framed screenshots made from the real game.
- The game now lives at playshiphead.com; invite links use it, and hello@playshiphead.com reaches Matt.
- Protection, the iPhone app project, live online moves and computer players go live on the site together.

## 2026-12-03
- Database locked down: browsers can no longer write to any table directly or read the tables they never need; everything goes through the server.
- New attack test runs 18 hostile requests against the live database and checks every one is refused.
- Live server (v15) already runs the whole stack: protection, push, computer players, live updates and table polish; live-tested again after the lockdown.
- PR #12 merged. Server v15 deployed and live-tested: the v11 to v13 server plus invisible card on a skip card.
- The play-direction arrow only shows with three or more players still in.
- The stinger lock reads "Stinger · 3s only".
- Picking a card with matches shows two buttons: Play one Q and Play both (Play all 3 for more).
- Final flip is slower: it rises face down, hangs while the heartbeat quickens, then turns over in slow motion.
- The stinger lock reads "3 only", or "3 or 4 only" when the invisible card is on (replaces "Stinger · 3s only").
- The direction arrow only shows when a card can reverse play and three or more are still in.
- After your last face-up card goes on you can try a face-down card straight away: the same number goes on, and you can keep going while they match.
- New players start on Matt's house rules: invisible 4, skip a go 8, stinger 3, face-down follow-up on. Shown as the House preset.
- Add ?show to the address for a strip of buttons that jumps to each new feature.

## 2026-11-25
- Picking a card with matching cards in hand lifts the matching ones with a bold gold frame, and the fan opens round them so every one can be seen and tapped in a big hand.
- Multiple cards play without the button: tap a picked card again, tap the pile, or pick every matching card and they go straight on. The Play button stays.
- Invisible card now plays on a skip card too (Matt's ruling, replaces the skip exception); the skip card still counts underneath. Needs the server redeployed (handler-ca58ac741567).
- Burn effect is a fireball: it lands on the pile, the pile catches and chars, then crumbles to ash on its way to the burn pile. BURN word unchanged. Burn sound and achievement renamed to match (Burn it down).
- STINGER in flame lettering appears once, over the pile, when a stinger is played and when someone gets stung. The second STUNG by your own cards is gone.

## 2026-11-24
- Server limits how fast one player or one network can send requests, make tables, join tables and send reports; caps open tables per player.
- An hourly cleanup removes stale lobbies, abandoned games, old reactions and unused anonymous accounts.
- Names can only be set through the server, so the name filter can't be skipped.
- Delete my data in the profile removes the online account and everything on the phone.
- Press and hold another player's name at an online table to block or report them; a blocked player can't join your tables.
- Privacy policy, terms and help pages at /privacy, /terms and /support, linked from the profile.
- Ready for a Cloudflare Turnstile check on new online accounts (off until the site key is added).
- Live test removes its own test users at the end; old test users and tables deleted.
- Server v11 deployed and live-tested.
- iPhone app project (Capacitor): brand icon and splash, iPhone only, portrait, privacy manifest, real haptics through the app.
- Invite links and notification taps open the right table in the app.
- After a first online game the app asks once for notifications; friends get told when a game is dealt or a rematch is offered (switches on when the Apple push key is added).
- Cloud build set up to send app builds to TestFlight without a Mac.
- Server v12 deployed and live-tested.
- Online moves arrive live instead of waiting for the next check.
- The host can add computer players to an online table; they play their own moves at a readable pace, skip votes and come to rematches.
- If someone is away for 90 seconds on their go, the computer plays it; after three times it takes their seat.
- Leaving mid-game now offers Leave for good: the computer takes your seat and you finish last.
- Server v13 deployed and live-tested.

## 2026-11-23
- The see-through rule is called "Invisible card" everywhere, including the Rules tab and table votes.
- Effects and pauses are longer so burns, pick-ups and their words can be read; a CPU's face-down follow-up tries are quick.
- Achievement pop-ups sit at the top of the screen, clear of every card.
- Invisible card shows itself, then the card beneath, then itself again.
- The last-card reveal turns over slowly as it grows and moves to the centre, with no hover first.
- Setup explainer for face-down follow-up matches the tap rule.
- Lower than (was Seven lower than) can sit on any card except 2 and 10, 7 by default, from the welcome card, Rules tab, codes and votes; server redeployed with it.
- The welcome card's rules line is now a button that opens the full Rules tab.
- Head to head against friends now comes from the server, so both phones show the same score; the copy on the phone is only a fallback.
- Server writes a game's result before the final view, so the game-over sheet never misses the last game.
- Live test checks head to head on the real server.

## 2026-11-22
- Live test tool updated for the face-down tap rule; server v8 deployed and live-tested.
- Face-down follow-up is now a choice: after a face-down card goes on, tap another to try it (a match goes on, a miss goes in your hand) or tap Done. Server redeployed with it.
- Card back is now a casino house back: royal blue, double gold frame, gold medallion with SH.
- New card-brand identity: S over a spade and H over a heart as a double-ended card, gold frame, spade-with-heart emblem, Bodoni wordmark; header, icon, favicon, card back and share card updated.
- Brand blue darkened to royal #152f78 across card back, icon, favicon, logo and share card.
- Original court cards restored; card faces get crisp white stock, a fine edge, bolder indices and a flat gold plate.
- Pot outline is a soft inset ring instead of a dashed box.
- Coach card copy: "Always on: 2 resets, 10 burns, ace high"; no arrow shorthand.
- Decided against light mode: table looks stay per player (felt, back, colour-blind deck).

## 2026-11-21
- Repo memory: CLAUDE.md (session routine), docs/STATE.md (live state, next steps, decisions), this changelog, `npm run status`. Old merged branches effects, setup-v2 and reactions-names deleted.
- "You is out" grammar fix in the move line.
- Server v7: "Your go!" reaction. Live test covers it.
- Merged into Shiphead: final face-down flip (heartbeat on both phones, lift, tease, slow turn, gold or red verdict, slow-motion release), quick house rules card for first-time players, pairs glow and prompt, reaction chips at big moments, head-to-head tally on the online game-over sheet, online fixes (guest losing name plates after a mid-deal resync, wait timer, leave confirm, background-tab title).
- Table polish and named haptics (tick, play, lock, bad, burn, stung, pick, boom, heartbeat, lift, turn, flipok, flipno, win, lose).
- Rebrand to Shiphead: double-ended court card logo, wordmark, icons, manifest, og image, invite texts.
- One-tap online rematch (server op `rematch`, shed_tables.next_code). Server v6.
- Edge function deploys by URL: handler built to server/build and imported from raw.githubusercontent.
- Server v5 live with the merge to main: reactions relay, invite peek, rude-name check, face-down follow-up.
- Online UX: waiting room status line and pinned Start, first-timer name box on invites, no coach card online, swap phase names who you wait for.
- Face-down follow-up house rule; online polling 450 ms while waiting; invisible card, water and achievement toast polish.
- Seven lower than and Stinger as tick rows; bigger 2-player cards; STUNG over the stung player's cards.
- First 30 seconds: play first, name only when it matters, one-tap invites. First real 2-player game, Matt and Tali.

## 2026-11-20
- Online reactions relay and clean player names.
- Achievements, invite links (WhatsApp, share, QR), quicker CPUs, reactions vs CPU.
- Setup as the start screen, dropdown rule builder, saved rules, colour rules.
- Card effects: stinger glow, STUNG flame, cold-water burn, invisible flicker.
- Loser becomes Rock Bottom. Capacitor config added.
- Renamed The Mouse Shed to Seven Lower Than. Initial import.
