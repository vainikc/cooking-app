// Talks to our server (agent/api.py). API keys live only on the server.
import type { DiagramSpec } from '@shared/types/diagram';
import type { Recipe } from '@shared/types/recipe';
import type { GateResult } from './diagrams';

import Constants from 'expo-constants';

// During development the app loads its code from your Mac (e.g. "192.168.1.3:8081"),
// and the recipe server runs on the same Mac on port 8787. Using that host means
// the app follows your Mac's Wi-Fi address automatically when it changes.
// EXPO_PUBLIC_API_URL is only the fallback (and what a real deployment would use).
const DEV_HOST = Constants.expoConfig?.hostUri?.split(':')[0];
const API_URL = (DEV_HOST ? `http://${DEV_HOST}:8787` : (process.env.EXPO_PUBLIC_API_URL ?? '')).replace(/\/$/, '');

export type JobStatus = {
  job_id: string;
  status: 'running' | 'done' | 'error';
  stage: number;
  stages: string[];
  error: string | null;
  recipe: Recipe | null;
  diagrams: DiagramSpec[];
  gate_results: GateResult[];
  cost_usd: number;
  seconds: number;
};

export type UploadKind = 'link' | 'text' | 'pdf' | 'photo' | 'video' | 'idea';

export function apiConfigured() {
  return API_URL.length > 0;
}

async function check(res: Response) {
  if (!res.ok) {
    let msg = `Server error (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') msg = body.detail;
    } catch {
      // keep generic message
    }
    throw new Error(msg);
  }
  return res.json();
}

export async function startAnalysis(
  kind: UploadKind,
  input: { url?: string; text?: string; file?: { uri: string; name: string; mimeType: string }; profile?: object }
): Promise<string> {
  if (!apiConfigured()) throw new Error('Server address missing: set EXPO_PUBLIC_API_URL in app/.env');
  const form = new FormData();
  form.append('kind', kind);
  if (input.url) form.append('url', input.url);
  if (input.text) form.append('text', input.text);
  if (input.profile) form.append('profile', JSON.stringify(input.profile));
  if (input.file) {
    // React Native's FormData accepts { uri, name, type } for files.
    form.append('file', { uri: input.file.uri, name: input.file.name, type: input.file.mimeType } as any);
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}/recipes/analyze`, { method: 'POST', body: form });
  } catch {
    throw new Error("Can't reach the recipe server. Is it running on your Mac, on the same Wi-Fi?");
  }
  const body = await check(res);
  return body.job_id as string;
}

export async function getJob(jobId: string): Promise<JobStatus> {
  const res = await fetch(`${API_URL}/jobs/${jobId}`);
  return check(res);
}

export async function getCosts() {
  const res = await fetch(`${API_URL}/costs`);
  return check(res);
}

export async function getHealth(): Promise<boolean> {
  if (!apiConfigured()) return false;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch(`${API_URL}/health`, { signal: ctl.signal });
    return res.ok;
  } finally {
    clearTimeout(t);
  }
}

// ---- Cook with what I have ---------------------------------------------------
export type PantryIdea = {
  title: string;
  why: string;
  total_time_min: number;
  difficulty: 'easy' | 'medium' | 'hard';
  uses: string[];
  missing: string[];
};
export type PantryResult = { ingredients: string[]; unclear: string | null; ideas: PantryIdea[] };

export async function pantrySuggest(photos: { uri: string }[], profile?: object, extra?: string[]): Promise<PantryResult> {
  if (!apiConfigured()) throw new Error('Server address missing: set EXPO_PUBLIC_API_URL in app/.env');
  const form = new FormData();
  photos.forEach((p, i) => form.append('photos', { uri: p.uri, name: `pantry_${i}.jpg`, type: 'image/jpeg' } as any));
  if (profile) form.append('profile', JSON.stringify(profile));
  if (extra?.length) form.append('ingredients', JSON.stringify(extra));
  let res: Response;
  try {
    res = await fetch(`${API_URL}/pantry/suggest`, { method: 'POST', body: form });
  } catch {
    throw new Error("Can't reach the recipe server. Is it running on your Mac, on the same Wi-Fi?");
  }
  return check(res);
}
