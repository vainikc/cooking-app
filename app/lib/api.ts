// Talks to our server (agent/api.py). API keys live only on the server.
import type { DiagramSpec } from '@shared/types/diagram';
import type { Recipe } from '@shared/types/recipe';
import type { GateResult } from './diagrams';

import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';

// During development the app loads its code from your Mac (e.g. "192.168.1.3:8081"),
// and the recipe server runs on the same Mac on port 8787. Using that host means
// the app follows your Mac's Wi-Fi address automatically when it changes.
// EXPO_PUBLIC_API_URL is only the fallback (and what a real deployment would use).
const DEV_HOST = Constants.expoConfig?.hostUri?.split(':')[0];
const API_URL = (DEV_HOST ? `http://${DEV_HOST}:8787` : (process.env.EXPO_PUBLIC_API_URL ?? '')).replace(/\/$/, '');

export type JobStatus = {
  job_id: string;
  kind: UploadKind;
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

export type UploadKind = 'link' | 'text' | 'pdf' | 'photo' | 'video' | 'idea' | 'recreation';
export type UploadFile = { uri: string; name: string; mimeType: string; blob?: Blob };

export function apiConfigured() {
  return API_URL.length > 0;
}

/** Same limits as the server (agent/api.py), checked before uploading. */
export const UPLOAD_LIMITS = { videoMB: 200, videoMin: 15, pdfMB: 30, photoMB: 25 };

/** A friendly message if this file is over the limits, else null. */
export function uploadProblem(
  kind: 'video' | 'pdf' | 'photo',
  sizeBytes?: number | null,
  durationMs?: number | null
): string | null {
  const mb = (sizeBytes ?? 0) / (1024 * 1024);
  if (kind === 'video') {
    const min = (durationMs ?? 0) / 60000;
    if (min > UPLOAD_LIMITS.videoMin)
      return `That video's too long (${Math.round(min)} min). Try one under ${UPLOAD_LIMITS.videoMin} minutes.`;
    if (mb > UPLOAD_LIMITS.videoMB)
      return `That video's too big. Try one under ${UPLOAD_LIMITS.videoMin} minutes.`;
  }
  if (kind === 'pdf' && mb > UPLOAD_LIMITS.pdfMB)
    return `That PDF is too big. Try one under ${UPLOAD_LIMITS.pdfMB} MB.`;
  if (kind === 'photo' && mb > UPLOAD_LIMITS.photoMB)
    return `That photo is too big. Try one under ${UPLOAD_LIMITS.photoMB} MB.`;
  return null;
}

async function check(res: Pick<Response, 'ok' | 'status' | 'json'>) {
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

function photoForUpload(uri: string): File {
  let photo: File;
  try {
    photo = new File(uri);
    if (!photo.exists || !photo.size) throw new Error('Empty or unreadable photo');
  } catch {
    throw new Error("Couldn't read that photo. Select it again from your library or take a new one.");
  }
  const problem = uploadProblem('photo', photo.size);
  if (problem) throw new Error(problem);
  return photo;
}

async function postUpload(path: string, form: FormData, supportsExpoFetch: boolean) {
  let res: Pick<Response, 'ok' | 'status' | 'json'>;
  try {
    const request = supportsExpoFetch ? expoFetch : fetch;
    res = await request(`${API_URL}${path}`, { method: 'POST', body: form });
  } catch {
    if (await getHealth().catch(() => false)) {
      throw new Error("The recipe server is reachable, but the upload didn't go through. Try again with a smaller photo or a screenshot.");
    }
    throw new Error("Can't reach the recipe server. Is it running on your Mac, on the same Wi-Fi?");
  }
  return check(res);
}

export async function startAnalysis(
  kind: UploadKind,
  input: { url?: string; text?: string; file?: UploadFile; profile?: object }
): Promise<string> {
  if (!apiConfigured()) throw new Error('Server address missing: set EXPO_PUBLIC_API_URL in app/.env');
  const form = new FormData();
  form.append('kind', kind);
  if (input.url) form.append('url', input.url);
  if (input.text) form.append('text', input.text);
  if (input.profile) form.append('profile', JSON.stringify(input.profile));
  const sendsPhoto = kind === 'photo' || kind === 'recreation';
  if (input.file?.blob) {
    form.append('file', input.file.blob, input.file.name);
  } else if (sendsPhoto && input.file) {
    form.append('file', photoForUpload(input.file.uri));
  } else if (input.file) {
    // Keep sending larger videos and PDFs through the native URI-based upload path.
    form.append('file', { uri: input.file.uri, name: input.file.name, type: input.file.mimeType } as any);
  }
  const body = await postUpload('/recipes/analyze', form, sendsPhoto || !input.file || !!input.file.blob);
  return body.job_id as string;
}

export async function getJob(jobId: string): Promise<JobStatus> {
  const res = await expoFetch(`${API_URL}/jobs/${jobId}`);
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
    const res = await expoFetch(`${API_URL}/health`, { signal: ctl.signal });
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
  photos.forEach((p) => form.append('photos', photoForUpload(p.uri)));
  if (profile) form.append('profile', JSON.stringify(profile));
  if (extra?.length) form.append('ingredients', JSON.stringify(extra));
  return postUpload('/pantry/suggest', form, true);
}
