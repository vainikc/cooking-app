import { TokenSource } from 'livekit-client';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { SessionProvider, useSession } from '@livekit/components-react';
import { markCookSignalClosing, markCookSignalOpening } from '@/lib/cookSignalClose';

// Both values come from the app's ".env" file (see README).
// The token server lets the phone join a LiveKit call without holding any
// secret keys. It is LiveKit Cloud's built-in *development* token server:
// fine for testing on our own phones, must be replaced before launch.
const tokenServerId = process.env.EXPO_PUBLIC_LIVEKIT_TOKEN_SERVER_ID ?? '';
// Which AI agent to invite into the call. Must match AGENT_NAME in agent/chef.py.
const agentName = process.env.EXPO_PUBLIC_AGENT_NAME || 'chef';

interface ConnectionContextType {
  isConfigured: boolean;
  isConnectionActive: boolean;
  connectionError: string | null;
  connect: () => void;
  disconnect: () => void;
}

const ConnectionContext = createContext<ConnectionContextType>({
  isConfigured: false,
  isConnectionActive: false,
  connectionError: null,
  connect: () => {},
  disconnect: () => {},
});

export function useConnection() {
  return useContext(ConnectionContext);
}

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [isConnectionActive, setIsConnectionActive] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const pendingStart = useRef<AbortController | null>(null);
  const teardown = useRef<Promise<void>>(Promise.resolve());

  const tokenSource = useMemo(
    () => TokenSource.developmentTokenServer(tokenServerId),
    []
  );

  const session = useSession(tokenSource, { agentName });
  const { start: startSession, end: endSession } = session;

  const connect = useCallback(() => {
    if (pendingStart.current) return;
    const controller = new AbortController();
    pendingStart.current = controller;
    setIsConnectionActive(true);
    setConnectionError(null);
    void teardown.current
      .then(() => {
        if (!controller.signal.aborted) {
          markCookSignalOpening();
          return startSession({
            signal: controller.signal,
            tracks: { microphone: { enabled: false } },
          });
        }
      })
      .catch((error) => {
        if (pendingStart.current !== controller || controller.signal.aborted) return;
        pendingStart.current = null;
        setIsConnectionActive(false);
        setConnectionError("Couldn't connect to your chef. Check your connection and try again.");
        console.warn('Cooking call could not connect', error);
      });
  }, [startSession]);

  const disconnect = useCallback(() => {
    markCookSignalClosing();
    pendingStart.current?.abort();
    pendingStart.current = null;
    setIsConnectionActive(false);
    setConnectionError(null);
    teardown.current = teardown.current
      .then(async () => {
        markCookSignalClosing();
        try {
          await endSession();
        } finally {
          markCookSignalClosing();
        }
      })
      .catch((error) => {
        console.warn('Cooking call could not close cleanly', error);
      });
  }, [endSession]);

  const value = useMemo(
    () => ({
      isConfigured: tokenServerId.length > 0,
      isConnectionActive,
      connectionError,
      connect,
      disconnect,
    }),
    [connect, disconnect, isConnectionActive, connectionError]
  );

  return (
    <SessionProvider session={session}>
      <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>
    </SessionProvider>
  );
}
