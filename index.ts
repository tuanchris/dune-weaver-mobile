import { registerRootComponent } from 'expo';

import App from './App';
// Defines the notification check's background task at startup (TaskManager needs it in global scope).
import './src/lib/notify';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
