# Closed Test Tester Kit — BlastDown

Messages and questions for the Google Play closed test (track "Closed testing -
Alpha", build 36). Drafted 2027-01-02; nothing here has been sent or published.
The owner sends the messages and owns the feedback form.

## How a tester gets in

Google only lets in people whose Google account is on the tester list.

1. The tester sends the Gmail address they use on their phone's Play Store.
2. The owner adds it to the list "Blastdown testers" in Play Console.
3. The tester opens the join link, taps "Become a tester", then installs from
   Google Play.

Links (read from Play Console on 2027-01-02):

- Join on the web: `https://play.google.com/apps/testing/com.blastdown.app`
- Install on Android, after joining:
  `https://play.google.com/store/apps/details?id=com.blastdown.app`

The links work only after Google has approved the release and only for listed
addresses; everyone else sees "app not available".

Google's rule for this account: at least 12 testers opted in for 14 days in a
row. A tester who leaves the test stops counting, so the messages ask people to
stay in for the full two weeks.

## Message 1 — people you know (WhatsApp, SMS)

> Hi! I've made a mobile puzzle game called BlastDown and Google needs 12
> people to test it for 2 weeks before I'm allowed to publish it. Would you
> help? It's free, Android only, and takes two minutes to set up. All I need
> from you now is the Gmail address you use on your phone's Play Store. I'll
> send you the link after that.

## Message 2 — after their address is on the list

> Thank you! You're on the list. Two steps:
>
> 1. Open this link and tap "Become a tester":
>    https://play.google.com/apps/testing/com.blastdown.app
> 2. Then install the game from Google Play:
>    https://play.google.com/store/apps/details?id=com.blastdown.app
>
> Please keep it installed and stay in the test for 14 days; Google counts the
> days. Play whenever you feel like it, even a few minutes helps.
>
> Good to know: the ads in this version are Google's sample ads marked "Test
> Ad". Nothing is sold and nothing costs money. The game sends anonymous play
> statistics (no name, account or device number); you can switch that off under
> Settings, "Privacy & Ad Choices", "Share anonymous statistics".
>
> If the link says the app isn't available, check that the Play Store is signed
> in with the same Gmail address you gave me.

## Message 3 — free tester groups (Reddit, Discord, Facebook groups)

> **[Android] BlastDown, a block puzzle with ticking fuses. Looking for closed
> testers (14 days)**
>
> BlastDown is an 8×8 block puzzle where some pieces carry a countdown: clear
> them before they reach zero or they blow up part of your board. There is a
> Daily Puzzle with a streak, and Freeze, Defuse and Undo power-ups.
>
> I'm a solo developer and need testers opted in for 14 days to get through
> Google's closed-test rule. Free, no account, no purchases. Ads in this build
> are Google's sample ads.
>
> How to join: send me by direct message the Gmail address your Play Store
> uses. I add you to the tester list and send the join link. Happy to test
> your app in return.
>
> What helps most: play a few runs and the Daily Puzzle, then tell me anything
> that broke, confused you or felt unfair. There is a two-minute feedback form.

Check each group's rules before posting; some allow tester requests only in a
weekly thread.

## Message 4 — day 7 reminder

> Quick thanks for testing BlastDown. One week down, one to go. Please keep it
> installed until [date]. If you have two minutes, this short form tells me
> what to fix: [form link]

## Feedback form

About two minutes, nine questions. Form settings: do not collect email
addresses, no sign-in required, every question optional except the first.

Status 2027-01-02: built in Google Forms in the owner's account as
"BlastDown closed test: your feedback" (nine questions plus the two
follow-ups under questions 5 and 6, read back in Google's preview).
Published the same day on the owner's word, responders "Anyone with the
link"; the tester link was fetched with no sign-in and served the questions
(HTTP 200). The link itself is kept out of this public repository so that
strangers cannot fill the form: the owner pastes it over "[form link]" when
sending message 4.

Also 2027-01-02, on the owner's word: the tester link was entered in Play
Console's Testers tab ("Feedback URL or email address") and saved. Play holds
it under "Changes not yet submitted for review"; testers see it in Play only
after it is sent for review and approved.

1. **How many days did you play BlastDown?** One / 2–3 / 4–7 / more than 7
2. **Which phone did you play on?** Short text, for example "Redmi Note 12".
   Optional.
3. **Did anything break?** Crash, freeze, a button that did nothing, a reward
   you did not get. Long text: what you were doing and what happened.
4. **Was anything confusing in the first few minutes?** Long text.
5. **Did the game ever feel unfair?** Never / Once or twice / Often. Then:
   "What happened?" Long text.
6. **How were the advertisements?** Did not notice them / Fine / A bit much /
   Too many. Then: "Did an ad ever fail to give its reward?" Yes / No.
7. **Did you try the Daily Puzzle?** Yes, and I came back for it / Yes, once /
   No / Did not notice it
8. **How likely are you to open BlastDown again tomorrow?** Scale 1 (not at
   all) to 5 (certainly)
9. **One thing you would change, and one thing you liked.** Long text.

Why these: questions 3 to 6 feed fixes during the test; 7 and 8 are the "reason
to return" check; Google's production-access application also asks what
feedback the testers gave and what was changed because of it, so keep the
answers.

## Where the form link goes

- In message 4 and at the end of message 2 if wanted.
- In Play Console, closed-test track, "Testers" tab, field "Feedback URL or
  email address": testers see it on the test's Play page. Until a form exists
  the contact address from the privacy policy can stand there.

## Keeping count

Play Console's Dashboard shows "testers currently opted-in". The 14 days start
when that number reaches 12 and the release is live. Aim for 15 to 20 listed
addresses so that a few dropouts do not reset the count.
