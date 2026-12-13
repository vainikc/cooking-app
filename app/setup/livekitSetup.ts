// Setup code for LiveKit React-Native
import { registerGlobals } from '@livekit/react-native';
import { LogBox } from 'react-native';
import { config as rxjsConfig } from 'rxjs';
import { isRoomStreamInterrupted } from '@/lib/interruptedStream';

registerGlobals();

// LogBox shouldn't cover the cooking UI for this recoverable SDK transport log.
// The original message still appears in the dev console; other errors remain visible.
LogBox.ignoreLogs([/^error reading from signal stream\b[\s\S]*(?:WebSocket|WS closed unexpectedly)/]);

const onUnhandledError = rxjsConfig.onUnhandledError;
rxjsConfig.onUnhandledError = (err: unknown) => {
  if (isRoomStreamInterrupted(err)) return;
  if (onUnhandledError) onUnhandledError(err);
  else throw err;
};
