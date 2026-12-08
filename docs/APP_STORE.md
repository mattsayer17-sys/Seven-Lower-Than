# Shiphead: App Store listing

Everything App Store Connect asks for, ready to paste. Screenshots: `store/screenshots/6.9/` (1320 x 2868, Apple's
6.9-inch iPhone size, which App Store Connect scales down for the smaller iPhones). Rebuild them with
`npm run build && node tools/store-shots.js`.

## App information
- **Name** (30 max): Shiphead
- **Subtitle** (30 max, Apple refused exactly 30): Shed card game, your rules
- **Bundle ID:** com.playshiphead.app
- **SKU:** SHIPHEAD-IOS-1
- **Primary category:** Games, subcategory Card. **Secondary:** Games, Board
- **Content rights:** no third-party content
- **Copyright:** 2026 Matthew Sayer (switch to Sayer Studios Ltd when the account moves to the company)
- **Price:** Free. **Availability:** 174 countries, China mainland left out (it needs a security assessment and an AIGC filing)
- **Support URL:** https://playshiphead.com/support
- **Marketing URL:** https://playshiphead.com
- **Privacy policy URL:** https://playshiphead.com/privacy

## Promotional text (170 max, can change any time without review)
Play the shed card game the way your group plays it. Pick your house rules, deal, and send friends a link. They sit straight down, no sign-up.

## Description
Shiphead is the card game everyone knows by a different name: shed, palace, karma. And every group plays it differently. So Shiphead lets you set the rules.

Play the same or higher. Get rid of every card. The last one holding cards hits Rock Bottom.

YOUR HOUSE RULES
Twos reset, tens burn, four of a kind clears the pile. Then switch on your own: Lower than, Skip a go, Invisible card, Stinger, face-down follow-ups, and more. Pick which card does what. Save your rules and share them as a code.

PLAY FRIENDS ONLINE
Make a table and send the link. Friends tap it and sit straight down. No accounts, no passwords. Vote on rule changes at the table. Add a computer player to fill a seat. If someone wanders off, the computer plays their go.

FEEL EVERY MOVE
Pairs lift together and play with one tap. Tens burn the pile in a fireball. Stingers lock it down. And when it comes to the last face-down card, the heartbeat starts.

ON YOUR OWN
Play the computer at three levels, anytime, even offline. Daily deal: the same cards for everyone, one go a day, share your result and keep your streak going.

Free to play. No gambling, no prizes, just cards.

## Keywords (100 max, comma separated, no spaces)
shed,palace,karma,card game,cards,friends,multiplayer,house rules,daily,offline,classic,party

## What's new (first version)
First release. Deal in, set your house rules, and play friends online.

## Age rating answers
- Violence, horror, mature themes, sexual content, profanity, drugs, alcohol: None
- Simulated gambling: None (no betting, chips, or prizes)
- Contests: None
- Unrestricted web access: No
- User-generated content: Yes, limited. Players pick a display name (filtered for offensive words) and send preset reactions only (no free text). Report and block are built in.
- Messaging and chat: No free text chat; preset reactions only
- Advertising: No
- Expected result: 9+ (or the lowest the questionnaire allows)

## App Privacy (nutrition label)
Tracking: **No.** Third-party advertising or analytics: **None.**

Data collected, all for **App Functionality**, all **linked to the player's anonymous account**, none used for tracking:
- Identifiers: User ID (a random account ID made when you first play online)
- User Content: Gameplay Content (moves and results of online games), Other User Content (display name, preset reactions, reports)
- Contact Info: Email Address, only if the player chooses Save your progress (App Functionality: sign-in code and restoring progress). If they also tick the news box, Developer's Advertising or Marketing too.

Not collected: name, phone, location, contacts, photos, health, financial info, browsing, purchases, diagnostics.
Solo play collects nothing; profiles and records stay on the device.

## Sign-in information for App Review
No sign-in needed. Notes for the reviewer:

> Shiphead needs no account. Solo play works offline from the first launch. To try online play on one device: tap New, choose Friends online, tap Next: online table, make a table, then tap "Add a computer player" and Start game. The computer plays its own moves. Press and hold an opponent's name to block or report them. Profile > Delete my data removes the online account and everything on the device.

## Before submitting
- [x] Apple Developer membership active (approved, Team ID 96F8Q7PUN7, individual, renews 4 Dec 2027); Team ID in public/.well-known/apple-app-site-association
- [ ] APNs key: secrets APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC=com.playshiphead.app in Supabase
- [ ] App record created in App Store Connect with the bundle ID above
- [ ] Codemagic connected; tag `ios-0.1.0` builds and uploads to TestFlight
- [ ] TestFlight check on a real iPhone: haptics, invite link opens the table, notification arrives, Delete my data
- [ ] Screenshots uploaded (6.9-inch set), text above pasted, age rating and privacy answered
