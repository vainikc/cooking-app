// Setup code for LiveKit React-Native
import { registerGlobals } from '@livekit/react-native';
import { getLogger, LogLevel, LoggerNames } from 'livekit-client';
import { LogBox } from 'react-native';
import { config as rxjsConfig } from 'rxjs';
import { isCookCloseSignalDiagnostic } from '@/lib/cookSignalClose';
import { isRoomStreamInterrupted } from '@/lib/interruptedStream';

registerGlobals();

// Preserve the diagnostic in the console, but don't turn local reconnect
// cancellation into a red screen. Real signal failures still log as errors.
const signalLogger = getLogger(LoggerNames.Signal);
const signalFactory = signalLogger.methodFactory;
signalLogger.methodFactory = (method, level, name) => {
  const emit = signalFactory(method, level, name);
  if (method !== 'error') return emit;
  const warn = signalFactory('warn', level, name);
  return (message, ...rest) => {
    if (typeof message === 'string' && isCookCloseSignalDiagnostic(message)) warn(message, ...rest);
    else emit(message, ...rest);
  };
};
signalLogger.setLevel(signalLogger.getLevel() as LogLevel, false);

// LogBox shouldn't cover the cooking UI for this recoverable SDK transport log.
// The original message still appears in the dev console; other errors remain visible.
LogBox.ignoreLogs([/^error reading from signal stream\b[\s\S]*(?:WebSocket|WS closed unexpectedly)/]);

const onUnhandledError = rxjsConfig.onUnhandledError;
rxjsConfig.onUnhandledError = (err: unknown) => {
  if (isRoomStreamInterrupted(err)) return;
  if (onUnhandledError) onUnhandledError(err);
  else throw err;
};
