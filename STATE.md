# Release state

Point-in-time notes. Durable rules live in AGENTS.md / CLAUDE.md.

## 2026-12-31: 1.5.3 — German and French

- **What**: 1.5.2 plus the app in German and French. The owner chose to publish without waiting
  for testers. Both store builds come from `78c0b71`.
- **Android**: versionCode 42 released to production at full rollout (androidpublisher API); it
  is on the internal track too.
- **iPhone**: build 37 (built on this Mac, Xcode 27.3) is on TestFlight. It goes to the App Store
  once 1.5.2 (36), waiting for review, is out. Nobody has opened it yet.
- **Not checked**: the French by a native speaker; a real phone or table.
- **Create from text** stays off here (`CREATE_TEXT = false`); it is planned for 1.6.0.

## 2026-12-30: 1.5.2 — table search crash, crash reports, notification ask

- **Why**: Play's user-perceived crash rate was 5.65% over 28 days (limit 1.09%). Most of it is
  `ServiceQueryReply` in `libjdns_sd_embedded.so`: react-native-zeroconf 0.14.0 used a search after
  the app had ended it. Fixed by 0.17.7; `npm run check-android-discovery` crashes the old library
  and passes the new one.
- **Also in it**: Firebase Crashlytics without Analytics (Settings › Diagnostics switches it off)
  and one more ask about pattern notifications for plan owners who have them off.
- **Order** (owner, 2026-12-30): Android first, then iPhone and desktop at the same version.
  Android versionCode 40: 39 is the German and French test on Play's internal track.
- **iPhone**: the release build compiles with dynamic frameworks (Xcode 27.3), opens on the Duo simulator and
  reaches Crashlytics; not tried on a device. The App Privacy label must be uploaded before it goes out.
- **Test crash**: a throwaway build's crash reached Crashlytics from the emulator. A network whose DNS
  blocks `crashlyticsreports-pa.googleapis.com` (the owner's does) gets no reports through; the
  phone keeps them and sends them from another network.
- **Not fixed**: one user's `TextAttributeProps.getLetterSpacing` exception on 1.5.1.

## 2026-12-13: 1.5.1 — Android opens again (Play only)

- **Customer report** (Android crash dialog, same day as 1.5.0): reproduced on the Pixel 8
  (Android 17) by installing a 1.5.0 release apk over 1.4.0: every cold start died in
  `androidx.startup.InitializationProvider` → `WorkManagerInitializer` with
  `NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init>`, before any JS. WorkManager
  came with `expo-background-task` (new in 1.5.0); Room 2.6.1's consumer rule keeps
  `RoomDatabase` subclasses without members, and R8 full mode then drops the no-arg constructor
  Room calls by reflection. `dexdump` of the Play AABs: 1.5.0 has no `WorkDatabase_Impl.<init>`,
  1.5.1 has it. Fix: `-keep class * extends androidx.room.RoomDatabase { <init>(); }` in
  `extraProguardRules`. `BackgroundTaskWork(Context, WorkerParameters)` survives R8 too (dexdump);
  the background task itself was not run on the release build (needs a notify switch on).
- **Play**: 1.5.0 (versionCode 36) HALTED in production through the androidpublisher API, so
  1.4.9 served while 1.5.1 waited; 1.5.1 = versionCode 37 to production with `changelogs/37.txt`,
  in review. Built from the `_release-1.5.0/` worktree. **No iOS or desktop release** (the
  owner's rule for a one-platform fix; WorkManager is Android-only), so the iOS
  `release_notes.txt` still holds 1.5.0's copy.
- **Why nothing caught it**: R8 runs only in a release Gradle build, and none of the checks
  (tsc, `expo export`, the `check-*` scripts) builds or runs one; 1.5.0's release skipped the
  AGENTS.md step "after adding a native module, check a release build on a phone" (no phone
  attached), and it was the first release with WorkManager.

## 2026-12-13: 1.5.0 + firmware v0.3.3 — LED data pin, home on start, notifications

- **Firmware v0.3.3** = v0.3.2 + `$LED/Pin` (NVS override of `leds: data_pin`, read at boot;
  accepts only free native-output GPIOs minus strapping/console/flash pins — ESP32 also 9/10/29,
  S3 also 35-37; `/sand_settings` adds `LED/Pins`, `LED/PinActive`, `LED/PinConfig`; a stored
  pin not free at boot falls back to `data_pin`, untested) + `$Sand/HomeOnBoot` (default ON;
  OFF skips the homing startup line; ON homes even with none, so **S3 tables now home at
  power-on**, owner's call). On DWMP: pins listed 4,18,19,22,23,25,26,27,32 (9/10/29 showed up
  on the first build and were reserved), 36/16/12 refused, 18 and 25 applied after `$Bye`,
  HomeOnBoot OFF/ON both ways. `$CD` writes NVS values (LED count etc.) into the file as its
  defaults and drops comments (checked with a scratch `cdtest.yaml`). Torture gate on the
  release build: CLEAN, 5901 requests, 0 reboots, 0 alerts, heap_min 19.7 KB, lowest
  heap_largest 23.5 KB. DWMP runs the published v0.3.3 image (`$I` = v0.3.3). S3 not run.
- **Held back from v0.3.3** (owner's call): the CoreXY two-square split, homing `park_mm` and
  the `releaseMotors` backport, unrun on a rectangle. They're on the local firmware branch
  `corexy-split-wip` (not pushed); the main firmware checkout still has its uncommitted WIP.
- **App 1.5.0**: Settings › LED strip › Data pin (pending note + Restart table via `stopFirst`),
  the owner's Homing work (Home on start, sensored homing via `$CD`) and notifications, the
  sand-preview caption fix. Owner tested on iPhone against DWMP. Android R8 build NOT checked
  on a phone (none attached): first release with expo-notifications / task-manager /
  background-task.
- **Builds from git worktrees** at the release commits (`_release-1.5.0/`), assets copied in.
  **iOS**: build 35 (cloud), altool, `fastlane deliver --skip_screenshots` (copy
  `demo_password.txt` too, it's gitignored), attached + submitted via the ASC API:
  WAITING_FOR_REVIEW, build 35 verified. **Android**: versionCode 36 to production, named
  1.5.0, `changelogs/36.txt` (androidpublisher API). **Desktop**: v1.5.0 by hand (notarized),
  notes without the notifications bullet (phone-only); `releases/latest` = v1.5.0.

## 2026-12-05: 1.4.9 — Pattern Hub grid no longer bounces after a pick

- **Customer report** (back after a renovation): scroll the hub to the bottom, pick a pattern,
  "weird scrolling". Picking moved the sync panel out of the grid's header to pin it above the
  grid. FlatList keeps the old offsets of rows it has unmounted, so its spacers came out a
  panel's height off, again and again: logged on the sim as the content height stepping down
  by exactly 138.7 pt (the signed-out panel + margin) while iOS clamped the offset each time.
  Matching the heights first (hint kept, Deselect slot reserved, margins) did NOT fix it: the
  rule is that the header must not change height at all while scrolled down.
- **Fix**: the pinned panel floats over the grid and its header slot keeps its measured height;
  the table-status line under Sync to table always takes its line (blank when there's no
  reason); pull-to-refresh's spinner is offset below the floating panel (`progressViewOffset`,
  honoured on iOS Fabric). Owner checked the floating panel on the iOS sim with scroll/layout
  logging (no list resize after a pick); the status-line slot and spinner offset went out
  checked only by tsc and the iOS/web exports.
- Known, accepted: a sync's progress panel is taller than its slot, so at the top of the list it
  covers part of the header; signing in while patterns are picked leaves the slot at the
  sign-in panel's height until Deselect.
- **Builds from a clean clone pair** again (the main checkout still holds the notification
  work). **Android**: versionCode 35 to production with `changelogs/35.txt`. **iOS**: build 34
  (cloud, iphoneos27.1), altool, `fastlane deliver --skip_screenshots`, attached + submitted
  through the ASC API: WAITING_FOR_REVIEW, build 34 attached (verified). **Desktop**: v1.4.9
  released by hand (notarized app in the dmg + exe); `releases/latest` = v1.4.9.

## 2026-12-05: 1.4.8 + firmware v0.3.1 — LEDs off after the table sits idle

- **Why**: a firmware-only owner missed the Pi's "LED idle timeout": the idle effect stayed on
  until Still Sands at night.
- **Firmware v0.3.1** = v0.3.0 + `$LED/IdleTimeout` (0..1440 min, 0 = never). Counts while the
  machine is Idle/Alarm (so a playlist's between-patterns pause too, as the Pi does; Hold keeps
  it on); the off is in memory (`led.override` `timeout`) and any `$Sand/Led` write wakes it.
  Torture gate on DWMP (fw=v0.3.1): CLEAN, 5763 requests, 8 patterns, 0 reboots, 0 alerts,
  board heap_min 15.4 KB, lowest sampled heap_largest 28.7 KB. CI images report v0.3.1;
  artifacts tracked in `757ab8d7`. DWMP runs it (now at 192.168.2.173: the LAN moved to
  192.168.2.x).
- **App 1.4.8**: LEDs › While playing or idle › "Turn off when idle" (toggle + minutes field,
  clamped 1..1440 on blur), shown only when `/sand_settings` has `LED/IdleTimeout`; the
  `timeout` override note; the power button wakes it.
- **Builds came from a clean clone pair** (scratch `rel/dune-weaver-{mobile,desktop}` at the
  release commit + real copies of the generated assets): the main checkout had uncommitted
  notification work with three new native deps, EAS packages the working tree by `.easignore`
  (not git), and desktop refuses to build when mobile's deps drift.
- **Android**: versionCode 34 to production with `changelogs/34.txt` (androidpublisher API). The
  service-account key now lives in `/Volumes/SSD/Downloads-archive-2026-12/`; `eas.json`'s
  submit paths still name `~/Downloads` (unused: we don't `eas submit`).
- **iOS**: build 33 (cloud), altool, version 1.4.8 created by `fastlane deliver
  --skip_screenshots`, build attached and submitted through the ASC API: WAITING_FOR_REVIEW.
- **Desktop**: v1.4.8 released by hand (notarized app in the dmg + exe); `releases/latest` = v1.4.8.
- HA and Touch: not released this round. HA's light turn-on goes through `/sand_led`, so it
  wakes a timed-out strip like the app does (checked in HA's api.py, not run from HA).

## 2026-11-28: 1.4.7 + firmware v0.2.10 + HA v0.3.0 + Touch v0.1.7 — easier on the table

- **Why**: firmware v0.2.8-v0.2.10's heap work (upload gate 409, chunk coalescing, ETag 304s,
  in-place manifest add) left clients doing work the table now does itself. Every client was
  checked end to end through a logging pass-through proxy per table (`dwproxy.py`), the app on
  an Android emulator, Touch in its sim, HA on the live box.
- **Firmware v0.2.10** = rc2 + an in-place cut of a deleted pattern from `/patterns/index.json`
  (`PatternManifest::removeAll`; ~0.2 s near the end, ~0.65 s at the front of DWMP's 58 KB).
  Torture gate on DWMP: CLEAN, 4766 requests, 8 patterns, 0 reboots, 0 alerts, board heap_min
  9.5 KB, heap_largest floor 6.6 KB. DWMP runs the released image (`$I` = v0.2.10).
- **App 1.4.7**: manifest add skipped on fw ≥ v0.2.3, remove on ≥ v0.2.10; copy-to-table checks
  the target's status and revalidates its catalog by ETag; no 409 upload retry; `/sand_log` waits
  for Idle on pre-v0.2.10; an unreachable DWCX shows the round library.
- **Android**: versionCode 33 to production with `changelogs/33.txt` (androidpublisher API).
- **iOS**: build 32 (cloud, iphoneos27.1), altool, App Store version 1.4.7 created by
  `fastlane deliver --skip_screenshots` and submitted through the ASC API: WAITING_FOR_REVIEW,
  build 32 attached (verified).
- **Desktop**: v1.4.7 released by hand (notarized dmg + exe); `releases/latest` = v1.4.7.
- **HA v0.3.0**: firmware Install from HA (owner's OTA work, with the image picked by the
  table's `mcu`: every release ships esp32 + esp32s3, and the first cut refused any two-image
  manifest), ETag revalidation of the pattern list, failed list loads retried 1 → 15 min.
- **Touch v0.1.7**: playlist delete fixed (it sent a full path as `filename`), playlist counts
  cached by name, upload refused while the table runs, no `/sand_status` retry, 60 s poll while
  asleep. The sim's "203 patterns" was its HTTP shim overflowing `rxbuf`.

## 2026-11-24: 1.4.6 + firmware v0.2.9 — player times, on every platform

- **Tester report** (Discord): with a pattern running, both player numbers counted up, the
  time left in negatives, and the time spent was wrong. The player timed the pattern from when
  the app first saw it (firmware has sent `elapsed` since v0.1.15; the app never read it), and
  re-estimated the time left from the whole percent every render, so it climbed while the
  percent sat still. Now the start comes from `elapsed`, and the estimate comes from the exact
  `fraction` when it moves and counts down in between. Hidden while held.
- **Checked on an Android emulator against DWMAX**: 1.4.3 opened 112 s in showed 0:06 → 0:31
  while the table counted 112 → 136, time left -5:00 → -16:29. The fix showed 5:08 at the
  table's 310 s, time left 58:57 → 57:38 over 34 s (±20 s wobble this early: progress is in
  0.1% steps), hidden on pause, back on resume.
- **Firmware v0.2.9** stops `elapsed` while held (`HoldClock`, fed by `set_state`), so the
  estimate is no longer long after a resume. The app follows `elapsed` exactly while held, so
  its clock doesn't snap back every 1.5 s there. 1.4.6 works with older firmware too.
- **Android**: versionCode 32 to production with `changelogs/32.txt` (androidpublisher API).
- **iOS**: build 31 (cloud, iphoneos27.1), altool, new App Store version 1.4.6 created and submitted through the ASC API: WAITING_FOR_REVIEW,
  build 31 attached (verified).
- **Desktop**: v1.4.6 released (notarized dmg + exe); `releases/latest` = v1.4.6. A plain
  `npm run dist` skips notarization and Windows: use the README's by-hand line (API key env
  vars, `-- --mac --win`). Its CI still fails on every tag.

## 2026-11-18: 1.4.5 — flat sand preview fixed, on every platform

- **Customer report** (iPhone 13 Pro, iOS 27.2.1, app 1.4.3): the sand player played, but the
  sand stayed flat (no clear, no grooves), only the ball moved. The engine's R32F heightfield is
  sampled LINEAR, which needs `OES_texture_float_linear`; that GPU lacks it, so the textures are
  incomplete and read 0, with no error. `lib/floatLinearShim.mjs` (injected by SandView before the
  page, so the engine KEY and the hub's renders are unchanged) filters in the shaders there.
  `npm run check-sand-shim` reproduces it (sd 69.4 normal, 8.6 hidden, 69.4 with the shim). Not
  yet seen on an affected phone. On-phone sand stills moved to `<KEY>-2` (flat ones re-render).
- **Android**: versionCode 31 to production with `changelogs/31.txt` (androidpublisher API).
- **iOS**: 1.4.4 (build 29) was pulled from review while IN_REVIEW; that App Store version was
  renamed 1.4.5, given build 30 (cloud, iphoneos27.1) and both releases' notes, and is
  WAITING_FOR_REVIEW. 1.4.4 never shipped on iOS; build 29 is burned.
- **Desktop**: v1.4.5 released (notarized dmg + exe); `releases/latest` = v1.4.5. Desktop keeps
  the extension, so `SandView.web.tsx` has no shim; it ships for parity.
- dune-weaver-viewer's own web Sand page has the same flaw on such phones (engine untouched).

## 2026-11-17: 1.4.4 + firmware v0.2.6 — long LED strips, on every platform

- **Firmware v0.2.6** (cut from `origin/main` in a worktree, not the WIP tree; torture gate
  skipped, owner's call): own effects picked strip indices with `random8(lim)`, a `uint8_t`
  lim, so past 255 LEDs Twinkle, Glitter, Dissolve, Ripple, Drip, Lightning, Fireworks and
  Juggle reached only the first n % 256 LEDs (300 → the first 44). `random16(lim)` and an int
  Juggle scale fix it. The same change is in the firmware WIP tree, which is still 11 commits
  behind `origin/main`.
- **App**: `ledSim.ts` mirrors it; Settings › LED strip takes 1–400 (firmware v0.2.5 raised
  `$LED/Count` to 400). Checked with a scratch harness at 49/255/256/300/400 LEDs (every effect
  reaches the strip's last 10%) and `fx_parity.py --leds 400` (114/114 WLED ports match).
- **Android**: versionCode 30 to production with `changelogs/30.txt`, via the androidpublisher
  API (upload + track + commit in one edit).
- **iOS**: build 29 (cloud, iphoneos27.1), altool, new App Store version 1.4.4 submitted
  through the ASC API.
- **Desktop**: v1.4.4 released (notarized dmg + exe); `releases/latest` = v1.4.4.

## 2026-11-16: 1.4.3 — Android nav bar, keyboard and toasts, on every platform

- **Sheets clear Android's nav bar** (customer report, 3-button navigation: a playlist's Play sat
  under it). `Sheet.tsx`'s JS sheet ends in an EMPTY bottom `SafeAreaView`; safe-area-context's
  Android view returns no insets while its height is 0 (`getSafeAreaInsets`: `view.height == 0`
  → null), and inside a Modal it is its own provider, so it never padded. `minHeight: 1`.
- **Found in an Android + iOS audit right after**:
  - Android/web: toasts fired while a sheet is up drew UNDER it (a Modal is its own window / a
    portal): each JS sheet's Modal renders its own `Toaster`.
  - Android: every `KeyboardAvoidingView` had `behavior` undefined there, so the keyboard covered
    fields (the LED colour sheet's hex box, onboarding): `padding` on both platforms now.
  - Both: tab screens had no keyboard handling, so a field low on a Settings page (Wi-Fi
    password, Still Sands, Playback/Homing/LED strip numbers, Control's speed) sat under it.
  - Known, left: iOS number pads have no Return key (fields commit on blur: tap outside); in
    split view the clear picker (JS page sheet + `automaticallyAdjustKeyboardInsets`) doubles
    the gap.
- **Android**: TWO builds are named 1.4.3. versionCode 28 (the nav-bar fix alone) went to
  production first; 29 (everything) replaced it in production minutes later, with the full
  notes (`changelogs/29.txt`). Both committed via the androidpublisher API, no `eas submit`.
- **iOS**: build 27 was cancelled before upload (number burned). Build 28 (cloud): altool, then
  1.4.3 created and submitted through the ASC API with only the keyboard line as its notes
  (toasts over sheets already worked on iOS): WAITING_FOR_REVIEW, build 28 attached (verified).
- **Desktop**: v1.4.3 was published, deleted with its tag, then re-released with everything
  (notarized app in the dmg + exe); `releases/latest` = v1.4.3.
- The first rule from this release (now in CLAUDE.md): a fix for ONE platform ships only there.
  This one went everywhere because the audit's fixes reach every platform.

## 2026-11-16: 1.4.2 — sand contrast, on every platform

- **Sand contrast, hub-side**: `LEVELS` in `scripts/sand-page.js` (grey ~48–173 → 6–248), engine
  KEY `745a08f5` → `62132a40`. The renderer was deployed with it, but Cloud Run renders ~2 a
  minute, so its sweep was cancelled; the hub's previews were rendered on this Mac and uploaded
  with the renderer's new `export` / `seed` commands (see its README). All 650 carry the new
  KEY; a dry-run sweep finds nothing to render.
  Live revision: `sand-renderer-00008-r7b`, `DAILY_RENDERS=400`.
- Apps before 1.4.2 keep the flat previews they've already cached (their URL carries the old
  KEY); uncached ones load the new renders, and desktop 1.4.1 refetches after 5 min (max-age).
- **iOS**: 1.4.1 (build 25) was pulled from review unreviewed; that App Store version was renamed
  1.4.2, given build 26 and both releases' notes, and is WAITING_FOR_REVIEW. Build 25 never
  shipped; don't reuse it.
- **Android**: versionCode 27 committed to production with its Play notes through the
  androidpublisher API. `eas submit` sat ~35 min in EAS's queue and then failed on the concurrent
  edit; nothing from it reached Play.
- **Desktop**: v1.4.2 released (notarized dmg + exe).

## 2026-11-14: 1.4.0 on every platform

- **1.4.0** catches every platform up after the Android-only 1.3.1: iOS build 24 (cloud,
  `iphoneos27.1`) and Android versionCode 25 are in store review, desktop v1.4.0 is released.
- iOS build 23 and Android versionCode 24 were uploaded and then pulled. Never reuse them; EAS's
  remote counter is already past them.
- **Create from text is held back** (`CREATE_TEXT = false`): see AGENTS.md, Create bullet.
- The App Store age rating now answers user-generated content Yes (the Pattern Hub) and social
  media No.
