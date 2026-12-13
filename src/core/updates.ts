/**
 * "Check for updates" (only when the user clicks). Everything here is pure: it reads the answer of GitHub and
 * decides if there is a newer version. It never builds an address from the answer: the links that the program
 * opens are fixed in the main process (see LINKS).
 */

/** The only addresses the program contacts or opens for this feature. Fixed on purpose. */
export const LINKS = {
  /** answered with the latest published release (a small JSON); read only */
  api: 'https://api.github.com/repos/blunderfind/BlunderFind/releases/latest',
  releases: 'https://github.com/blunderfind/BlunderFind/releases/latest',
  site: 'https://blunderfind.github.io/BlunderFind/',
  issues: 'https://github.com/blunderfind/BlunderFind/issues',
} as const;

export type LinkKey = Exclude<keyof typeof LINKS, 'api'>;

export function isLinkKey(v: unknown): v is LinkKey {
  return v === 'releases' || v === 'site' || v === 'issues';
}

/** Largest answer accepted (the real one has a few KB); anything bigger is ignored. */
export const MAX_ANSWER = 512 * 1024;

export type Version = readonly [number, number, number];

/** "1.0.1" or "v1.0.1" -> [1, 0, 1]. Anything else (letters, extra parts, huge numbers) -> null. */
export function parseVersion(text: unknown): Version | null {
  if (typeof text !== 'string') return null;
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function isNewer(candidate: Version, current: Version): boolean {
  for (let i = 0; i < 3; i++) {
    if (candidate[i]! !== current[i]!) return candidate[i]! > current[i]!;
  }
  return false;
}

export type UpdateResult =
  | { status: 'newer'; latest: string }
  | { status: 'current'; latest: string }
  | { status: 'error' };

/**
 * Reads the answer text of the "latest release" endpoint. Only the "tag_name" field is used, and only if it looks
 * like a version number; drafts and pre-releases are ignored. Anything unexpected is an error (never an action).
 */
export function readLatest(answer: string, currentVersion: string): UpdateResult {
  if (answer.length > MAX_ANSWER) return { status: 'error' };
  let data: unknown;
  try {
    data = JSON.parse(answer);
  } catch {
    return { status: 'error' };
  }
  if (typeof data !== 'object' || data === null) return { status: 'error' };
  const rec = data as Record<string, unknown>;
  if (rec['draft'] === true || rec['prerelease'] === true) return { status: 'error' };
  const latest = parseVersion(rec['tag_name']);
  const current = parseVersion(currentVersion);
  if (!latest || !current) return { status: 'error' };
  const text = latest.join('.');
  return isNewer(latest, current) ? { status: 'newer', latest: text } : { status: 'current', latest: text };
}
