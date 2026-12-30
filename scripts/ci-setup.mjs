// CI only: stand-ins for what a public checkout lacks. OVERWRITES firebase/, so it refuses to run elsewhere.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

if (!process.env.CI) {
  console.error('ci-setup.mjs overwrites firebase/google-services.json; it only runs in CI')
  process.exit(1)
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// dwcx-patterns is private: gen-geometry then bundles no G-code.
fs.mkdirSync(path.resolve(ROOT, '../dwcx-patterns/patterns'), { recursive: true })
// A project that doesn't exist: CI's test crashes must never reach the real one.
fs.mkdirSync(path.join(ROOT, 'firebase'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'firebase/google-services.json'), JSON.stringify({
  project_info: { project_number: '000000000000', project_id: 'ci-stand-in', storage_bucket: 'ci-stand-in.appspot.com' },
  client: [{
    client_info: { mobilesdk_app_id: '1:000000000000:android:0000000000000000', android_client_info: { package_name: 'com.duneweaver' } },
    oauth_client: [],
    api_key: [{ current_key: 'ci-stand-in' }],
    services: { appinvite_service: { other_platform_oauth_client: [] } },
  }],
  configuration_version: '1',
}, null, 2))
console.log('ci-setup: stand-in Firebase config, no G-code patterns')
