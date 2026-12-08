'use strict';
// Ads and the Remove ads purchase (iPhone app only; the website never shows ads).
// Until Matt's AdMob account exists these are Google's public TEST ids, which only ever show "Test Ad" creatives.
// Swap in the real ids from AdMob (Apps > Shiphead > Ad units) before the App Store build, and set testing: false.
// The app id also goes into ios/App/App/Info.plist (GADApplicationIdentifier).
module.exports = {
  enabled: false, // OFF in main until 1.1: turn on with the real AdMob ids. 1.0 builds from main must show no ads.
  testing: true,
  appId: 'ca-app-pub-3940256099942544~1458002511',
  interstitial: 'ca-app-pub-3940256099942544/4411468910',
  rewarded: 'ca-app-pub-3940256099942544/1712485313',
  // App Store Connect > Shiphead > Monetization > In-App Purchases (non-consumable, £2.99)
  removeAdsProduct: 'com.playshiphead.app.removeads',
  // pacing (the whole UX policy lives here so it can be tuned without touching code)
  graceGames: 4,       // no ads at all until this many solo games are finished on this phone
  everyGames: 3,       // then at most one break every 3 finished solo games
  minGapMs: 4 * 60e3,  // and never two breaks within 4 minutes
  passMs: 60 * 60e3,   // a watched reward video buys an hour with no breaks
  offerAfterBreaks: 2  // after the 2nd break, offer Remove ads once on the end screen
};
