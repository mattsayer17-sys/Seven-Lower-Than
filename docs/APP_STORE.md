# Shiphead: App Store listing

Draft listing. Verify the final signed build and disclosures before submission. Screenshots: `store/screenshots/6.9/` (1320 x 2868, Apple's
6.9-inch iPhone size, which App Store Connect scales down for the smaller iPhones). Rebuild them with
`npm run build:min && node tools/store-shots.js`.

Serve dist on localhost port 3000 during capture. Compare these previews with the iOS Simulator captures before upload.

## App information
- **Name** (30 max): Shiphead
- **Subtitle** (30 max, Apple refused exactly 30): Shed card game, your rules
- **Bundle ID:** com.playshiphead.app
- **SKU:** SHIPHEAD-IOS-1
- **Primary category:** Games, subcategory Card. **Secondary:** Games, Board
- **Content rights:** no third-party content
- **Copyright:** 2026 Sayer Studios Ltd
- **Price:** Free. **Availability:** 174 countries, China mainland left out (it needs a security assessment and an AIGC filing)
- **Support URL:** https://playshiphead.com/support
- **Marketing URL:** https://playshiphead.com
- **Privacy policy URL:** https://playshiphead.com/privacy

## Promotional text (170 max, can change any time without review)
Pick your house rules, challenge friends or try the Daily Deal. Keep your best cards for the final stretch, then take your chances on three blind flips.

## Description
Shiphead is a shedding card game for two to five players. You might know it as Shed, Palace or Karma.

Swap cards before the first turn to set up your three face-up cards. Match the pile or play higher. Once the deck runs out, finish your hand, play the face-up cards, then turn over your last three cards blind. First out wins. The last player holding cards is the Shiphead.

LEARN BY PLAYING
Follow an animated deal and try your first moves on the table. Pause whenever you like.

YOUR HOUSE RULES
Twos reset, sevens mean the same or lower, eights skip and tens burn. Four of a kind clears the pile. Add a Stinger, make a card invisible or change how blind flips work. Pick which card does what. Save your rules and share them as a code.

PLAY FRIENDS ONLINE
Make a table and send the link. Friends can join without entering an email address or password. Vote on rule changes at the table. Add a computer player to fill a seat. If someone wanders off, the computer plays their go.

FEEL EVERY MOVE
Pairs lift together. Play both or keep one back. Tens burn the pile in a fireball. Stingers lock it down. And when it comes to the last face-down card, the heartbeat starts.

ON YOUR OWN
Play the computer at three levels, anytime, even offline. Everyone gets the same Daily Deal. Your first attempt counts. Practise again, share your result and build a streak.

Free to play. No gambling, no prizes, just cards.

## Keywords (100 max, comma separated, no spaces)
shed,palace,karma,card game,cards,friends,multiplayer,house rules,daily,offline,classic,party

## What's new (first version)
First release. Deal in, set your house rules, and play friends online.

## Age rating review
Complete Apple’s current questionnaire using the signed app. Review user-generated names, preset social reactions, online competition and the Daily leaderboard. No betting, prizes, free-text player chat or unrestricted browsing. Ads are disabled for version 1.0. Apple assigns the rating.

## App Privacy review
Use the app and SDK privacy reports for the final answers. The app declares no cross-app tracking. Review the following as linked data because the same installation ID can accompany results and feedback.

- Account identifier, game results, selected names, reports and reactions support online play.
- The random installation ID accompanies usage events, feedback and Daily scores. Product interaction and gameplay data support analytics.
- Optional email addresses support save and restore, replies to feedback and separately opted-in developer marketing.
- Review customer support messages, notification tokens, network abuse controls and the SDK reports before submission.
- Verify the live policy includes solo play events, shared installation identifiers, retention and the scope of account deletion.

## Sign-in information for App Review
No sign-in needed. Notes for the reviewer:

> No sign-in is required to play. Solo play works offline from the first launch. To try online play on one device, tap Play a game, Friends online, Continue, then Make a table. Add a computer player and start the game. The computer plays its own moves. Press and hold an opponent's name to block or report them. Profile > Delete my data removes the online account and everything on the device.

## Before submitting
- [x] Apple Developer membership active (approved, Team ID 96F8Q7PUN7, individual, renews 4 Dec 2027); Team ID in public/.well-known/apple-app-site-association
- [ ] APNs key: secrets APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC=com.playshiphead.app in Supabase
- [ ] App record created in App Store Connect with the bundle ID above
- [ ] Codemagic connected; verify the iOS TestFlight run for the candidate commit and confirm processing in App Store Connect
- [ ] TestFlight check on a real iPhone: haptics, invite link opens the table, notification arrives, Delete my data
- [ ] Screenshots uploaded (6.9-inch set), text above pasted, age rating and privacy answered
