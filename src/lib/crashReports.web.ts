// Desktop (web): no crash reports; the Diagnostics row hides (CRASH_REPORTS_SUPPORTED).
export const CRASH_REPORTS_SUPPORTED = false
export const crashReportsOn = (): boolean => false
export const setCrashReports = async (_on: boolean): Promise<void> => {}
