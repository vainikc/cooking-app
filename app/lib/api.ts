// Talks to our server (agent/api.py). API keys live only on the server.
import type { DiagramSpec } from '@shared/types/diagram';
import type { Recipe } from '@shared/types/recipe';
import type { GateResult } from './diagrams';

import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import { File, UploadType } from 'expo-file-system';

// During development the app loads its code from your Mac (e.g. "192.168.1.3:8081"),
// and the recipe server runs on the same Mac on port 8787. Using that host means
// the app follows your Mac's Wi-Fi address automatically when it changes.
// An explicit EXPO_PUBLIC_API_URL also lets a trial use a different recipe server.
const DEV_HOST = Constants.expoConfig?.hostUri?.split(':')[0];
const API_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || (DEV_HOST ? `http://${DEV_HOST}:8787` : '')).replace(/\/$/, '');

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
export const UPLOAD_LIMITS = { videoMB: 200, videoSeconds: 120, pdfMB: 30, photoMB: 25 };

function timestampSeconds(value: string): number | null {
  if (/^[0-9]{1,6}$/.test(value)) return Number(value);
  const match = /^([0-9]{1,4}):([0-5][0-9])$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function youtubeClipProblem(startText: string, endText: string): string | null {
  const start = timestampSeconds(startText.trim() || '0');
  const end = timestampSeconds(endText.trim());
  if (start === null || end === null) return 'Enter times like 0:30 or 2:30.';
  if (end <= start) return 'The end time needs to be after the start time.';
  if (end - start > UPLOAD_LIMITS.videoSeconds) return 'Choose a section that is 2 minutes or less.';
  return null;
}

/** A friendly message if this file is over the limits, else null. */
export function uploadProblem(
  kind: 'video' | 'pdf' | 'photo',
  sizeBytes?: number | null,
  durationMs?: number | null
): string | null {
  const mb = (sizeBytes ?? 0) / (1024 * 1024);
  if (kind === 'video') {
    if ((durationMs ?? 0) > UPLOAD_LIMITS.videoSeconds * 1000)
      return "That video's too long. Trim it to 2 minutes or less and try again.";
    if (mb > UPLOAD_LIMITS.videoMB)
      return `That video's too big. Choose a video under ${UPLOAD_LIMITS.videoMB} MB.`;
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

function localFileForUpload(kind: 'photo' | 'video' | 'pdf', uri: string): File {
  let file: File;
  let size: number;
  try {
    file = new File(uri);
    size = file.size;
    if (!file.exists || !size) throw new Error('Empty or unreadable file');
  } catch {
    const label = kind === 'pdf' ? 'PDF' : kind;
    throw new Error(`Couldn't read that ${label}. Make sure it's downloaded to your device and select it again.`);
  }
  const problem = uploadProblem(kind, size);
  if (problem) throw new Error(problem);
  return file;
}

async function sendUpload<T>(send: () => Promise<T>, kind: UploadKind): Promise<T> {
  try {
    return await send();
  } catch {
    if (await getHealth().catch(() => false)) {
      const next = kind === 'video'
        ? 'Keep the app open and try again. If it still fails, try a shorter video saved on this device.'
        : kind === 'photo' || kind === 'recreation'
          ? 'Try a smaller photo or a screenshot.'
          : kind === 'pdf'
            ? 'Try a smaller PDF saved on this device.'
            : 'Try submitting it again.';
      throw new Error(`The recipe server is reachable, but the upload didn't go through. ${next}`);
    }
    throw new Error("Can't reach the recipe server. Is it running on your Mac, on the same Wi-Fi?");
  }
}

async function postUpload(path: string, form: FormData, kind: UploadKind) {
  const res = await sendUpload(
    () => expoFetch(`${API_URL}${path}`, { method: 'POST', body: form }),
    kind
  );
  return check(res);
}

export async function startAnalysis(
  kind: UploadKind,
  input: {
    url?: string;
    text?: string;
    file?: UploadFile;
    profile?: object;
    clip?: { start: string; end: string };
  }
): Promise<string> {
  if (!apiConfigured()) throw new Error('Server address missing: set EXPO_PUBLIC_API_URL in app/.env');
  const fields: Record<string, string> = { kind };
  if (input.url) fields.url = input.url;
  if (input.text) fields.text = input.text;
  if (input.profile) fields.profile = JSON.stringify(input.profile);
  if (input.clip) {
    fields.clip_start = input.clip.start;
    fields.clip_end = input.clip.end;
  }

  if (input.file && !input.file.blob && (kind === 'video' || kind === 'pdf')) {
    const file = localFileForUpload(kind, input.file.uri);
    const mimeType = file.type.startsWith('video/') ? file.type : input.file.mimeType;
    // Hand large files to the platform's uploader instead of constructing a
    // React Native fetch URI part or loading the video bytes into JavaScript.
    const result = await sendUpload(
      () => file.upload(`${API_URL}/recipes/analyze`, {
        uploadType: UploadType.MULTIPART,
        fieldName: 'file',
        mimeType,
        parameters: fields,
        sessionType: 'foreground',
      }),
      kind
    );
    const body = await check({
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      json: async () => JSON.parse(result.body),
    });
    return body.job_id as string;
  }

  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  if (input.file?.blob) {
    form.append('file', input.file.blob, input.file.name);
  } else if (input.file) {
    form.append('file', localFileForUpload('photo', input.file.uri));
  }
  const body = await postUpload('/recipes/analyze', form, kind);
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
  photos.forEach((p) => form.append('photos', localFileForUpload('photo', p.uri)));
  if (profile) form.append('profile', JSON.stringify(profile));
  if (extra?.length) form.append('ingredients', JSON.stringify(extra));
  return postUpload('/pantry/suggest', form, 'photo');
}
