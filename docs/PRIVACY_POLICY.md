# BlastDown Privacy Policy

**Effective date:** January 1, 2027
**App:** BlastDown (`com.blastdown.app`)
**Developer:** Naxum Games

This policy describes the Android version of BlastDown.

## Information stored on your device

BlastDown stores the following information locally in the app's private Android
storage:

- the active game, so it can be continued after pausing or closing the app;
- best score, tutorial-completion status and which first-use hints have been
  shown;
- lifetime totals for normal runs, such as runs played, pieces placed and
  lines cleared;
- Daily Puzzle results and the Daily streak;
- sound, music, haptics, and reduced-motion settings;
- your choices about the Daily reminder and about anonymous statistics; and
- the date the game was first opened, used to count days for the anonymous
  statistics described below.

BlastDown does not provide accounts, login, cloud save, user-generated content,
or a BlastDown-operated backend. Apart from the anonymous statistics described
below, the local information above is not uploaded by BlastDown. It remains until it is replaced by normal use, the app's data is
cleared, or the app is uninstalled.

## Advertising

BlastDown offers optional rewarded advertisements for the Freeze, Defuse and
Undo actions, for one continue when a run ends, and for restoring a Daily
streak. After some runs that have ended or that you have given up, the game
also shows a full-screen advertisement before the next run or when you leave
the run's end screen; never while a run is being played and never around the
Daily Puzzle. All of them come from Google AdMob. Core gameplay
works offline and does not require an ad. Production ads use the Google Mobile
Ads SDK and Google User Messaging Platform (UMP).

When an ad is requested, Google's SDK automatically collects and shares an IP
address (which may be used to estimate general location), product interactions
such as app launches, taps and video views, diagnostic/performance information,
and device or account identifiers including the Android advertising ID and app
set ID where available. Google states that these data are used for advertising,
analytics, and fraud prevention and are encrypted in transit using TLS. Ad
availability, personalization, and identifier use depend on the device,
jurisdiction, Google settings, and consent choices.

BlastDown asks UMP whether ads may be requested before initializing or loading
an ad. If consent cannot be resolved or ads are not eligible, the ad action is
unavailable and gameplay continues. BlastDown currently requests
non-personalized/limited inventory from the SDK even when an ad is eligible.

## Daily Puzzle

To confirm today's date for the Daily Puzzle, the game asks a Google server for
the current time. This request contains no information about you or your play.

If you turn on the Daily reminder, the game schedules a notification on your
device. No reminder data leaves your device.

## Anonymous statistics

BlastDown sends anonymous usage statistics to PostHog, an analytics service
that stores them in the European Union. They are counts of what happens in the
game: that the game was opened, how many days after it was first opened and in
which week that was, how long a session lasted, how a run or a Daily Puzzle
ended with its score and totals, how long a Daily streak is, whether the
tutorial was finished, whether an optional advertisement offer, such as the
continue, was used, whether an advertisement between runs was shown, and
which settings were changed. Each count carries the time it happened and the
game's build number. BlastDown does not send a name, an account, an advertising
ID, a device identifier, the device model, a location or any text you enter,
and it does not give an installation a number of its own. Your IP address
reaches PostHog as part of the request, as with any internet request; PostHog
is set to discard it. The statistics are used only to improve the game. You can
turn them off at any time under Privacy & Ad Choices.

## Consent and privacy choices

Where required, Google's UMP displays the applicable consent message. UMP, not
BlastDown custom storage, is authoritative for the consent state. The in-app
**Privacy & Ad Choices** screen can reopen Google's privacy-options form when
Google reports that it is required. Android advertising-ID controls are also
available in Android Settings.

## Third-party services

Three services receive requests from this app: Google Mobile Ads, including
UMP, for the advertisements; PostHog, for the anonymous statistics
above, sent by BlastDown's own code and not by a PostHog SDK; and a Google
server that answers the Daily Puzzle's time check. BlastDown does not include a
third-party analytics or crash-reporting SDK, and its error-reporting seam is a
no-op in production.

- [PostHog Privacy Policy](https://posthog.com/privacy)

- [Google Privacy Policy](https://policies.google.com/privacy)
- [How Google uses information from sites or apps that use its services](https://policies.google.com/technologies/partner-sites)
- [Google Mobile Ads data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)

Google controls retention of information processed by its advertising systems.
Refer to Google's policy and account/activity controls for current details.
BlastDown does not receive or retain a copy of Google's advertising profile or
consent record.

## Security

Local game data is kept in Android's app-private storage. Network traffic made
by Google Mobile Ads/UMP uses the SDK's encrypted transport, and the anonymous
statistics and the time check are sent over HTTPS. No method of local
storage or network transmission is completely secure, but BlastDown limits its
own stored data to what is needed for game continuity and preferences.

## Children and target audience

BlastDown is made for adults and is not directed at children. It does not
knowingly ask anyone for a name, contact details or other direct personal
information.

## Deletion and contact

BlastDown has no account to delete. Players can remove BlastDown's local data by
clearing app storage or uninstalling the app. Advertising identifiers can be
reset or deleted in Android Settings; Google controls deletion requests for data
it processes. The anonymous statistics carry nothing that ties them to a
person or a device, so a single player's statistics cannot be looked up or
deleted afterwards; turning the switch off stops them and discards any that
were still waiting on the device.

Questions or privacy requests: **Naxum Games**,
[info@naxumsol.com](mailto:info@naxumsol.com).

Material changes to this policy will update its effective date.
