# Shiphead playtest, 15 December 2026

## Which version was tested

Matt confirmed build 19 on the iPhone 14. [Codemagic](https://codemagic.io/app/6b15de72738710b8f8d911ff/build/6b2126632a030e9b85b15a95) uploaded 1.0 (19) from main at e12ceefd07721e48506a92da0a6449e229cfe03e. App Store Connect shows Testing with Team and Friends. Guided practice at 6b2ab81 was 22 commits ahead. The comparison used the actual IPA’s Payload/App.app/public/index.html with SHA-256 CEDC0FE9DA35EF915E5E9117871FE3C34F07D13A52896C15CE4B18C1ABDD181E. The local candidate has no TestFlight number.

## Findings

- **#73.** Build 19 predates the guided exchange. It also opened table rules under the home sheet. Its spaced “30 s” could wrap, though the exact orphan was not reproduced in Chrome. The candidate uses “Learn by playing”, clears conflicting overlays and accepts tapping the hand card followed by its swap target. Upgrade tests retain the name, seat count, sound and house rules.
- Build 19 hid the back at 200 ms during an 1800 ms turn. The face was still turned away until 900 ms. Guided practice already aligned the switch to 900 ms. The candidate keeps a stationary two-pixel edge and ties delayed callbacks to a single reveal. In Chromium the player double tap and CPU each resolved once at 390×844 and 844×390. The outer card stayed connected and opaque through turn and verdict, with centre and width varying by less than one CSS pixel. The separately sampled CSS frames use a cloned card. Native compositing still needs verification.
- **#74.** The approved guide uses real card faces, actions and table settings. On a 6, an 8 can play and an ordinary 4 cannot. With invisible 4 enabled, the example chooses another low card. A 10 could previously burn on a lower-than Jack or Ace by numeric comparison. The engine now enforces the existing no-burn rule for those ranks too.
- **#75.** With Stinger 3♥, hand 2♣ and invisible 4♣ face up, build 19 allowed the 4 on either seat with zero stock. Its play pool combined the two sources indiscriminately. With one stock card both seats correctly required pickup. The right stack holds burned cards. The original game history and stock count are unavailable. The candidate labels the stacks and dims unavailable cards.
- Guided practice already limited mixed plays to emptying the hand. With empty stock, all remaining hand cards of one rank may join any subset of matching face-up cards. Tests cover all six single-deck splits and keeping cards back. Face-down cards require empty stock, hand and face-up row. The candidate also checks this in race and follow-up paths. The active production shed v28 still uses the old pool. Update and verify the server separately before online acceptance.

## Reproduction

Run from the repository with Node 24, dependencies installed and CHROME_PATH pointing to Chrome. SHOTS selects the evidence folder. The build commands below only stage local files.

    node tools/build.js --minify
    node tools/build-fn.js
    npm run lint
    node --test --test-reporter=spec test/*.test.js
    node tools/playtest-73.js ../build19.html
    node tools/reveal-drive.js
    node tools/tap-up-drive.js dist-ios/index.html
    node tools/onboarding-drive.js dist-ios/index.html
    node tools/tutorial-audit.js dist-ios/index.html
    node tools/online-drive.js dist-ios/index.html

276 tests passed with none skipped. Home and guide checked at 320×568, 375×667, 390×844 and 844×390 with regular and enlarged text. Tutorial audit used QUICK=1. Online checks used the local test database with Windows screenshot paths. Two-player, four-player reload and blind follow-up games finished in 75, 109 and 61 moves. The online computer also completed a game. These results do not verify production or measure online flip frames.

## Acceptance still pending

Keep #73–75 open. Record the signed candidate number and commit, iOS version, fresh install and upgrade. On iPhone 14 capture home, guide, swap, lock and pickup, plus slow-motion local, CPU and online final flips. Confirm no gaps, repeated outcomes or clipped text in supported orientations and larger text. Check the guide with new players. Verify multiplayer against the matching server. No merge, deployment or native build was performed.
