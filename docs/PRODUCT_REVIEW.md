# Shiphead mobile review · 15 December 2026

The main opportunity is to teach on the same table players will use. A new player should recognise the lock, the action symbols and the direction of play by the time they deal their own hand. Returning players should be able to reach the next hand immediately.

This is a design comparison based on familiar interaction patterns. I did not test current competitor builds, measure their retention or run a comparative player study.

| Reference pattern | Friction in Shiphead | Change in this preview |
| --- | --- | --- |
| UNO! Mobile makes the way into a match prominent | A returning player sat through two opening cards and a background deal | Returning profiles go straight to home. A new player gets Learn in gold. After a game, Play takes priority. |
| Hearthstone teaches with staged play | The purpose of the face-up row was easy to miss | The guided hand demonstrates swaps. Selecting a hand card in a match marks the face-up alternatives. Locking seals that row. |
| Marvel Snap gives cards visual priority | Large opponent cards competed with the player's hand. Lock text covered the opening play. | Compact opponent area in short duels, wider hand fan, illustrated courts and lock badges on the affected cards. |
| UNO! uses persistent symbols for actions | Rules, turn text and the pile could overlap | Shared action symbols, a compact rules key, space above the pile and prompts that change with selection. |
| Solitaire daily challenges distinguish a recorded attempt from a replay | The first-attempt limit appeared too late | The Daily introduction explains scoring before the first deal. Replay remains practice. |
| Quick rematch flows in competitive card games | Leaving the result and returning from submenus could lead to a stray table | Solo results show total table turns and personal burns, with direct Home, Setup and Play again actions. |

## Shiphead's own strengths

House rules belong next to player count and difficulty. The current preset opens the rules editor. Edits wait for a new match. Shared codes, conflicting ranks, voting, invisible cards and stingers have dedicated checks. Friends can review the standard effects before creating a table. The profile now leads with the player's record and preserves an unfinished name when the avatar changes.

## Evidence and limits

The normal-speed launch check covers the short 393 × 645 browser viewport, Daily, the primer, setup, returning launch and lock-in. The automated guided hand reaches the blind finish. A 14-card hand at 320 × 568 improved from a minimum reachable strip of 50 × 24 to 50 × 48 pixels after the rules panel began closing at lock-in. Larger hands were checked through 24 cards. Online checks use the server logic with an in-memory database.

The HTTP Daily test initially reached the configured backend. Two test scores appeared on the 15 December board. Preview and automated sessions now keep scores local and suppress analytics. No server records were removed.

Before release, check physical iPhones for safe areas, sound, haptics, VoiceOver, interrupted animations and sideways layout. Test invites and reconnects on two devices against a staging backend. Observe first-time players trying swaps, a pickup and a blind follow-up without prompting. Record time to first legal play, missed taps, and whether they can explain when swaps close. No App Store or TestFlight build was produced.

## iPhone testing

Build with `npm run build`, serve dist on localhost port 3000, and run `SHOTS=/tmp/iphone node tools/iphone-layout.js`. Set CHROME_PATH or AUDIT_URL for another Chromium installation or test server. The script creates a fresh isolated profile per size and blocks requests to other origins. It simulates touch, screen scale and safe areas, checks the home and tutorial controls, setup actions and all six visible player cards, then locks in and verifies the transition into play. It saves five screenshots per size when SHOTS is set.

Test sizes in CSS pixels are 375 × 667, 390 × 844, 393 × 852, 402 × 874, 430 × 932 and 440 × 956, plus the 393 × 645 browser viewport. These are Chromium simulations. Confirm Safari Home Screen launch and native TestFlight behaviour separately on iOS.

For an HTTPS test deployment, open in Safari, tap Share, Add to Home Screen, enable Open as Web App if offered, then Add. Launch from the saved icon. A Home Screen installation does not bypass host authentication. Test builds on a separate host have their own local storage.
