// Connects the cooking screen to the assistant (agent/chef.py):
// - when the assistant says it's ready, send it the recipe (standard format)
//   and the list of diagrams this recipe has (core + generated)
// - receive diagrams the assistant sketches mid-cook, save them with the recipe
// - follow the assistant's "visual" attribute: which diagram to show, speed
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionState, Room, RoomEvent } from 'livekit-client';
import type { DiagramSpec } from '@shared/types/diagram';
import { appendRecipeDiagram, diagramsForRecipe, GateResult } from '@/lib/diagrams';
import type { Recipe } from '@/lib/recipes';
import { loadProfile, profileForAI } from '@/lib/profile';
import { isRoomStreamInterrupted } from '@/lib/interruptedStream';

export type ShownVisual = { spec: DiagramSpec; speed: number; nonce: string };

type VisualAttr = { action: 'show' | 'hide'; id: string; speed: number; nonce: string };

/** Published by the assistant when the recipe didn't arrive or isn't valid. */
export type RecipeError = { code: string; message: string; detail: string };
export type RecipeMeasurement = {
  ingredient: string; amount: string; servings: number; nonce: string; status: 'exact' | 'suggested';
};

/** Sent with the recipe so a new assistant session continues where you were. */
export type ResumeInfo = {
  step_index: number;
  timers: { id: string; label: string; ends_at_ms: number }[];
  started_at: number;
  camera?: string;
  skip_setup: boolean; // true = reconnect mid-cook (no setup screen again)
};

export function useCookAssistant(
  room: Room,
  recipe: Recipe | null,
  getResume?: () => ResumeInfo | null
) {
  const [specs, setSpecs] = useState<Map<string, DiagramSpec> | null>(null);
  const [agentIdentity, setAgentIdentity] = useState<string | null>(null);
  const [visual, setVisual] = useState<VisualAttr | null>(null);
  const [shown, setShown] = useState<ShownVisual | null>(null);
  // "listening" | "thinking" | "idle": published by the assistant around each turn
  const [turn, setTurn] = useState<string>('idle');
  const [error, setError] = useState<RecipeError | null>(null);
  const [measurement, setMeasurement] = useState<RecipeMeasurement | null>(null);
  const lastMeasurement = useRef('');
  // Wake word: the name to say, and whether the chef is listening right now.
  const [wakeWord, setWakeWord] = useState<string | null>(null);
  const [wakeOpen, setWakeOpen] = useState(true);
  const [attempt, setAttempt] = useState(0); // bumped by Retry -> send the recipe again
  const sentTo = useRef<string | null>(null); // which assistant session got the recipe
  const resumeRef = useRef(getResume);
  useEffect(() => {
    resumeRef.current = getResume;
  });
  const lastNonce = useRef<string | null>(null);

  // Load this recipe's diagrams (core library + saved generated ones).
  useEffect(() => {
    if (!recipe) return;
    diagramsForRecipe(recipe).then((list) => setSpecs(new Map(list.map((s) => [s.id, s]))));
  }, [recipe]);

  // Watch the assistant's attributes: "ready" and "visual".
  useEffect(() => {
    const read = () => {
      for (const p of room.remoteParticipants.values()) {
        const a = p.attributes ?? {};
        if (a.ready === '1') setAgentIdentity(p.identity);
        if (a.ready === '1' && a.measurement !== undefined && a.measurement !== lastMeasurement.current) {
          lastMeasurement.current = a.measurement;
          try {
            const value = a.measurement ? JSON.parse(a.measurement) : null;
            setMeasurement((value?.status === 'exact' || value?.status === 'suggested') && typeof value.amount === 'string' &&
              typeof value.ingredient === 'string' && typeof value.servings === 'number' &&
              typeof value.nonce === 'string' ? value : null);
          } catch {
            setMeasurement(null);
          }
        }
        if (a.turn) setTurn(a.turn);
        if (a.wake_word) setWakeWord(a.wake_word);
        if (a.wake) setWakeOpen(a.wake === 'open');
        if (a.error !== undefined) {
          try {
            const e = a.error ? (JSON.parse(a.error) as RecipeError) : null;
            if (e) console.warn('assistant could not load the recipe:', e.code, e.message, e.detail);
            setError(e);
          } catch {
            // ignore malformed
          }
        }
        if (a.visual) {
          try {
            setVisual(JSON.parse(a.visual));
          } catch {
            // ignore malformed
          }
        }
      }
    };
    // The assistant left (crashed, restarted, network): forget it so the next
    // one gets the recipe again.
    const gone = (p: { identity: string }) => {
      if (sentTo.current === p.identity) sentTo.current = null;
      setAgentIdentity((cur) => (cur === p.identity ? null : cur));
      setTurn('idle');
    };
    const disconnected = () => {
      sentTo.current = null;
      setAgentIdentity(null);
      setTurn('idle');
      setError(null);
      lastMeasurement.current = '';
      setMeasurement(null);
    };
    const reconnected = () => {
      read();
      setAttempt((n) => n + 1);
    };
    read();
    room.on(RoomEvent.ParticipantAttributesChanged, read);
    room.on(RoomEvent.ParticipantConnected, read);
    room.on(RoomEvent.ParticipantDisconnected, gone);
    room.on(RoomEvent.Disconnected, disconnected);
    room.on(RoomEvent.Reconnected, reconnected);
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, read);
      room.off(RoomEvent.ParticipantConnected, read);
      room.off(RoomEvent.ParticipantDisconnected, gone);
      room.off(RoomEvent.Disconnected, disconnected);
      room.off(RoomEvent.Reconnected, reconnected);
    };
  }, [room]);

  useEffect(() => {
    if (!measurement) return;
    const timer = setTimeout(() => setMeasurement(null), 12000);
    return () => clearTimeout(timer);
  }, [measurement]);

  // Send the recipe once the assistant is ready and we have everything.
  useEffect(() => {
    if (room.state !== ConnectionState.Connected || !agentIdentity ||
        sentTo.current === agentIdentity || !recipe || !specs) return;
    sentTo.current = agentIdentity;
    const resume = resumeRef.current?.() ?? null;
    const forById = new Map(recipe.diagrams.map((d) => [d.diagram_id, d.for]));
    const diagrams = [...specs.values()].map((s) => ({
      id: s.id,
      title: s.title,
      kind: s.kind,
      for: forById.get(s.id) ?? s.id.replace(/^core_/, ''),
    }));
    loadProfile()
      .then((p) => {
        if (sentTo.current !== agentIdentity) return;
        if (room.state !== ConnectionState.Connected) {
          sentTo.current = null;
          return;
        }
        return room.localParticipant.sendText(JSON.stringify({ recipe, diagrams, profile: profileForAI(p), resume }), {
          topic: 'cook.recipe',
          destinationIdentities: [agentIdentity],
        });
      })
      .catch((e) => {
        if (sentTo.current === agentIdentity) sentTo.current = null;
        if (!isRoomStreamInterrupted(e)) console.warn('could not send recipe to the assistant', e);
      });
  }, [agentIdentity, recipe, specs, room, attempt]);

  // Receive diagrams sketched mid-cook; keep them with the recipe for next time.
  useEffect(() => {
    if (!recipe) return;
    const handler = async (reader: { readAll: () => Promise<string> }) => {
      try {
        const { spec, gate } = JSON.parse(await reader.readAll()) as { spec: DiagramSpec; gate: GateResult };
        setSpecs((prev) => new Map(prev ?? []).set(spec.id, spec));
        await appendRecipeDiagram(recipe.id, spec, { ...gate, diagram_id: spec.id });
      } catch (e) {
        if (!isRoomStreamInterrupted(e)) console.warn('bad sketched diagram', e);
      }
    };
    room.registerTextStreamHandler('cook.diagram', handler);
    return () => room.unregisterTextStreamHandler('cook.diagram');
  }, [room, recipe]);

  // Never leave "thinking" up forever (e.g. Gemini decided it wasn't addressed).
  useEffect(() => {
    if (turn !== 'thinking') return;
    const t = setTimeout(() => setTurn('idle'), 8000);
    return () => clearTimeout(t);
  }, [turn]);

  // Turn the assistant's visual command into what's on screen.
  useEffect(() => {
    if (!visual || visual.nonce === lastNonce.current) return;
    lastNonce.current = visual.nonce;
    if (visual.action === 'hide') return setShown(null);
    const spec = specs?.get(visual.id);
    if (spec) setShown({ spec, speed: visual.speed || 1, nonce: visual.nonce });
  }, [visual, specs]);

  return useMemo(
    () => ({
      shown,
      dismiss: () => setShown(null),
      ready: !!agentIdentity,
      agentIdentity,
      error,
      measurement,
      wakeHint: wakeWord && !wakeOpen ? wakeWord : null,
      retry: () => {
        sentTo.current = null;
        setError(null);
        setAttempt((n) => n + 1);
      },
      heard: turn === 'listening' || turn === 'thinking' ? (turn as 'listening' | 'thinking') : null,
    }),
    [shown, agentIdentity, turn, error, measurement, wakeWord, wakeOpen]
  );
}
