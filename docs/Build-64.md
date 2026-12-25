# Shiphead 1.0 (64) • Friends

Based on GitHub 24e9e29 (63). Revert by branching from release/testflight-63 and using a new build number. No backend or rule changes.

- First place gets a themed confetti burst on the felt before results. Reduced motion keeps the static message. Regular solo games offer Play again on the first result screen. Daily Deal keeps its own results.
- Two returning humans at the same rules automatically deal when both join the rematch and the Build 64 host is present. Older hosts, parked tables, changed rules and group games retain manual Start.
- Play friends shows active invitation counts. Expired invitations clear on return. Failed Leave offers retry and a delayed private hand can recover.
- Settings and reward decks carry the SH mark. The felt uses the existing Shiphead wordmark.

Windows checks included 371 Node tests, lint, minified build and isolated Chrome fixtures for solo replay, invitations, leave failure and a second online deal. Test on two iPhones with crossed invites, lock-screen delivery, background return, second deal, reduced motion and the smallest display. No public submission.
