import type { UploadFile } from './api';

// References to the picker cache only; nothing is copied or persisted here.
const MAX_AGE_MS = 20 * 60 * 1000;
const photos = new Map<string, { file: UploadFile; expires: number }>();

export function rememberRecipePhoto(job: string, file: UploadFile) {
  photos.set(job, { file, expires: Date.now() + MAX_AGE_MS });
  if (photos.size > 6) {
    const first = photos.keys().next().value;
    if (first) photos.delete(first);
  }
}

export function recipePhotoFor(job?: string): UploadFile | null {
  if (!job) return null;
  const entry = photos.get(job);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    photos.delete(job);
    return null;
  }
  return entry.file;
}

export function forgetRecipePhoto(job: string) {
  photos.delete(job);
}
