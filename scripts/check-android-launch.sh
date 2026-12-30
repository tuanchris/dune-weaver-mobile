#!/bin/sh
# Release-build launch check: install a RELEASE apk on the attached Android phone or emulator,
# cold-start it and fail if the process dies or logs a crash. R8 runs only in release builds,
# so no other check sees what it strips (1.5.0 crashed on every launch: WorkDatabase_Impl's
# constructor was gone). Build the apk with: eas build --local -p android --profile preview
set -eu
APK=${1:?usage: npm run check-android-launch -- <release.apk>}
PKG=com.duneweaver
adb install -r "$APK" >/dev/null
adb logcat -b crash -c
adb shell am force-stop "$PKG"
adb shell am start -W -n "$PKG/.MainActivity" >/dev/null
perl -e 'select undef, undef, undef, 15'
CRASH=$(adb logcat -b crash -d | grep -A30 -e "Process: $PKG" -e ">>> $PKG <<<" || true)
if [ -n "$CRASH" ] || ! adb shell pidof "$PKG" >/dev/null; then
  echo "FAIL: $PKG crashed or exited"
  echo "$CRASH" | head -40
  exit 1
fi
echo "OK: $PKG still running 15 s after a cold start, no crash logged"
