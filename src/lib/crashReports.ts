// Crash reports: Firebase Crashlytics, no Analytics. Loading this file is what
// catches JS errors; native crashes are caught by the SDK itself. On by default
// in release builds, off in development, switched in Settings › Diagnostics.
// Never add a user id or log lines: the logs hold table names and addresses.
// Desktop (web) has none of it: crashReports.web.ts.
import { getCrashlytics, setCrashlyticsCollectionEnabled } from '@react-native-firebase/crashlytics'

const crashlytics = getCrashlytics()

export const CRASH_REPORTS_SUPPORTED = true
export const crashReportsOn = (): boolean => crashlytics.isCrashlyticsCollectionEnabled
export const setCrashReports = async (on: boolean): Promise<void> => {
  await setCrashlyticsCollectionEnabled(crashlytics, on)
}
