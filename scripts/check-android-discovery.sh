#!/bin/sh
# Table-discovery crash check: runs the mDNS library INSIDE a release apk (as R8 left it) on the
# attached phone or emulator and ends 200 searches while their answers are being delivered.
# Android fills freed memory with junk meanwhile, so a use-after-free crashes instead of getting
# lucky. react-native-zeroconf 0.14.0 fails this (1.5.1's top crash on Play). Installs nothing.
set -eu
APK=${1:?usage: npm run check-android-discovery -- <release.apk>}
SDK=${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}
HERE=$(cd "$(dirname "$0")" && pwd)
# The apk's own library version is what runs; these sources only compile the test against it.
LIB=${ZEROCONF_SRC:-$HERE/../node_modules/react-native-zeroconf/android/src/main/java}
JAR=$(ls "$SDK"/platforms/android-*/android.jar | sort -V | tail -1)
D8=$(ls "$SDK"/build-tools/*/d8 | sort -V | tail -1)
ABI=$(adb shell getprop ro.product.cpu.abi | tr -d '\r')
TMP=$(mktemp -d)
DEV=/data/local/tmp/dw-discovery
trap 'rm -rf "$TMP"; adb shell rm -rf $DEV >/dev/null 2>&1 || true' EXIT

mkdir "$TMP/classes"
javac -nowarn -Xlint:none -source 11 -target 11 -implicit:none -cp "$JAR" -sourcepath "$LIB" \
  -d "$TMP/classes" "$HERE/discovery-stress/com/github/druk/dnssd/DiscoveryStress.java"
find "$TMP/classes" -name 'DiscoveryStress*.class' -exec "$D8" --min-api 24 --lib "$JAR" --output "$TMP" {} +
unzip -q "$APK" "lib/$ABI/libjdns_sd_embedded.so" "lib/$ABI/libc++_shared.so" -d "$TMP"

adb shell "rm -rf $DEV && mkdir -p $DEV"
adb push "$APK" "$DEV/app.apk" >/dev/null
adb push "$TMP/classes.dex" "$DEV/stress.dex" >/dev/null
for so in "$TMP/lib/$ABI"/*.so; do adb push "$so" "$DEV/" >/dev/null; done
adb logcat -b crash -c
OUT=$(adb shell "cd $DEV && CLASSPATH=$DEV/app.apk:$DEV/stress.dex LD_LIBRARY_PATH=$DEV \
  LIBC_DEBUG_MALLOC_OPTIONS=fill_on_free timeout 180 app_process -Djava.library.path=$DEV /system/bin \
  com.github.druk.dnssd.DiscoveryStress 2>&1; echo exit=\$?" | tr -d '\r')
case $OUT in
  *DISCOVERY-STRESS-OK*exit=0*) echo "OK: 200 searches ended mid-answer, no crash" ;;
  *) echo "FAIL: table discovery"; echo "$OUT" | tail -20; adb logcat -b crash -d | head -40; exit 1 ;;
esac
