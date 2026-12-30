import { registerRootComponent } from 'expo';

import App from './App';
// Crash reports: loading it hooks JS errors, so it comes before the rest of the app's own code.
import './src/lib/crashReports';
// Defines the notification check's background task at startup (TaskManager needs it in global scope).
import './src/lib/notify';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
