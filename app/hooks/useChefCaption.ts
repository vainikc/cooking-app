import { useEffect, useState } from 'react';
import { Room, RoomEvent } from 'livekit-client';
import { isRoomStreamInterrupted } from '@/lib/interruptedStream';

const TRANSCRIPTION_TOPIC = 'lk.transcription';

/** Read the chef's caption incrementally, without leaking a rejected reader on hang-up. */
export function useChefCaption(room: Room): string {
  const [caption, setCaption] = useState('');

  useEffect(() => {
    let generation = 0;
    let latest = 0;
    let disposed = false;
    const clear = () => {
      generation++;
      setCaption('');
    };

    room.registerTextStreamHandler(TRANSCRIPTION_TOPIC, async (reader, sender) => {
      if (sender.identity === room.localParticipant.identity) return;
      if (room.remoteParticipants.get(sender.identity)?.attributes.ready !== '1') return;
      const stream = ++latest;
      const epoch = generation;
      let line = '';
      try {
        for await (const chunk of reader) {
          if (disposed || generation !== epoch || stream !== latest) break;
          line += chunk;
          setCaption(line);
        }
      } catch (error) {
        if (!disposed && !isRoomStreamInterrupted(error)) {
          console.warn('Could not read the chef caption', error);
        }
      }
    });

    room.on(RoomEvent.Reconnecting, clear);
    room.on(RoomEvent.Disconnected, clear);
    return () => {
      disposed = true;
      room.unregisterTextStreamHandler(TRANSCRIPTION_TOPIC);
      room.off(RoomEvent.Reconnecting, clear);
      room.off(RoomEvent.Disconnected, clear);
    };
  }, [room]);

  return caption;
}
