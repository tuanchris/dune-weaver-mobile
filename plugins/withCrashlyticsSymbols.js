// Sends the native libraries' symbols to Crashlytics with each Android release
// build, so a crash inside one names its functions. CRASH_SYMBOLS=off skips it
// (CI, test builds). The Crashlytics Gradle plugin is applied here because this
// runs before the library's own config plugin, which then leaves it alone.
const { withAppBuildGradle } = require('expo/config-plugins')

const MARKER = '// withCrashlyticsSymbols'
const BLOCK = `
${MARKER}
apply plugin: 'com.google.firebase.crashlytics'
android.buildTypes.release {
    firebaseCrashlytics { nativeSymbolUploadEnabled true }
}
afterEvaluate {
    ['assembleRelease', 'bundleRelease'].each { name ->
        tasks.named(name) { finalizedBy 'uploadCrashlyticsSymbolFileRelease' }
    }
}
`

module.exports = (config) =>
  process.env.CRASH_SYMBOLS === 'off'
    ? config
    : withAppBuildGradle(config, (c) => {
        if (!c.modResults.contents.includes(MARKER)) c.modResults.contents += BLOCK
        return c
      })
