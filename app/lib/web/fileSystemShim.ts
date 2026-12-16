// Browser stand-in for expo-file-system (web preview only; metro.config.js
// swaps it in for platform "web"). The phone app stores profile, progress,
// recipes and diagrams as JSON files; in a browser there is no file system, so
// the same small API is backed by localStorage. Uploads in the browser send the
// picked Blob directly (lib/api.ts), so File.upload isn't needed here.

const PREFIX = 'fs:';
const store = (): Storage | null =>
  typeof localStorage === 'undefined' ? null : localStorage;

type Parent = { uri: string } | string;
const join = (parts: Parent[]) =>
  parts
    .map((p) => (typeof p === 'string' ? p : p.uri))
    .join('/')
    .replace(/\/+/g, '/');

export const Paths = { document: { uri: 'document' }, cache: { uri: 'cache' } };

export const UploadType = { BINARY_CONTENT: 0, MULTIPART: 1 } as const;

export class File {
  uri: string;
  constructor(...parts: Parent[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split('/').pop() ?? '';
  }
  get exists() {
    return store()?.getItem(PREFIX + this.uri) != null;
  }
  get size() {
    return store()?.getItem(PREFIX + this.uri)?.length ?? 0;
  }
  get type() {
    return this.name.endsWith('.json') ? 'application/json' : '';
  }
  create(_opts?: unknown) {
    if (!this.exists) store()?.setItem(PREFIX + this.uri, '');
  }
  write(content: string) {
    try {
      store()?.setItem(PREFIX + this.uri, content);
    } catch (e) {
      console.warn('browser storage is full; not saved', this.uri, e);
    }
  }
  async text() {
    return store()?.getItem(PREFIX + this.uri) ?? '';
  }
  textSync() {
    return store()?.getItem(PREFIX + this.uri) ?? '';
  }
  delete() {
    store()?.removeItem(PREFIX + this.uri);
  }
  async upload(): Promise<{ status: number; body: string }> {
    throw new Error(
      'Uploading from a file path is phone-only; the browser sends the file directly.'
    );
  }
}

export class Directory {
  uri: string;
  constructor(...parts: Parent[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split('/').pop() ?? '';
  }
  get exists() {
    return store()?.getItem(PREFIX + this.uri + '/') != null;
  }
  create(_opts?: unknown) {
    store()?.setItem(PREFIX + this.uri + '/', 'dir');
  }
  delete() {
    const s = store();
    if (!s) return;
    const dir = PREFIX + this.uri + '/';
    for (const k of Object.keys(s)) if (k.startsWith(dir)) s.removeItem(k);
  }
  list(): (File | Directory)[] {
    const s = store();
    if (!s) return [];
    const dir = PREFIX + this.uri + '/';
    return Object.keys(s)
      .filter(
        (k) =>
          k.startsWith(dir) && k !== dir && !k.slice(dir.length).includes('/')
      )
      .map((k) => new File(k.slice(PREFIX.length)));
  }
}
