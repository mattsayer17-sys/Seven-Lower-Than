# Build 24 readiness · 16 December 2026

Keep Build 23 in Friends while feedback comes in. Use codex/issue-73 only. The iOS workflow distributes to Friends automatically. Check for pending jobs and the next Codemagic number before pushing an ios-* tag. Do not submit to App Review.

## Candidate

- Profile now shows win rate, current win streak and best recorded streak. Prior wins count for the rate. Best starts with any existing active run. Winning moments have no historic backfill.
- Each pair of humans scores one point for whoever finished ahead, even at a multiplayer table. Count retained results on the same accounts. A guest identity change, deletion or lost backup can break continuity. All known opponents refresh in batches of 20. Server v32 remains unchanged.
- iOS excludes the AdMob and native purchase packages and tracking permission text. Retained optional JavaScript is off by default. Confirm no ads, purchases or tracking prompt on the signed build.
- Updated privacy and support HTML remain local until deployed. Check the public pages before review. Verify that the 24-month event and feedback retention policy is enforced. The active shed_cleanup function does not cover either table. Never apply the draft cleanup without validating its scope.

## Test with Friends

1. Record both scores before starting. Play three completed online games on the same accounts. Use Rematch, then relaunch both phones and invite again. Change a name. Scores must mirror each other and increase by exactly three games. Check a multiplayer table with a computer separately.
2. Test the invite from Messages, background and resume, offline recovery and a notification on an iPhone and iPad. Verify sound, haptics, blind flips and the Profile button in split view. Check Daily Deal across midnight UTC, practice exclusions and rank after reconnect.
3. With disposable accounts, test Apple, Google and email callbacks, interrupted sign-in, backup conflict cancellation and restore to a second device. Verify deletion against the server and local storage. No deletion tests using personal records. Apple disconnection instructions are a fallback. Automatic provider revocation is unverified. Review Apple TN3194 and test subsequent sign-in.
4. Watch new players without giving hints. Can they finish, recognise why they picked up, and start another game or invite a friend? Capture model, build, mode, steps and screen recording for problems. Hold for crashes, stuck turns, incorrect moves or lost scores.

## Release review

- Run the signed iPhone and iPad simulator checks, scan and TestFlight processing. Check the exact version in Friends before installation. Repeat critical flows on the actual candidate.
- Review the archive privacy report against the seven declared linked categories. Check support email delivery, pushes, rate limiting, abuse handling and data retention. Confirm privacy answers and age rating in App Store Connect.
- Verify the live draft. Select the tested build, compare native screens with the six iPhone and six iPad candidates, upload accurate store images, disable mandatory reviewer login for guest play, add reviewer instructions and verify release timing with Matt. Never submit automatically.
- Use retention-metrics.sql to compare versioned iOS starts, first-day completions and return play. The sample counts installations, can include testers and practice, and misses unlabelled starts. Repeated finishes do not prove rematches. Wait for eligible cohorts before interpreting returns. Review crashes and support reports alongside those counts.
