// Mirrors backend/saved_parser.py (normalize_instagram_url) and main.is_valid_instagram_reel.
// The worker re-normalizes every URL, but duplicate checks compare these strings: change both together.

const REEL_PATH = /^https?:\/\/(?:www\.)?instagram\.com\/(reels?|p|share(?:\/(?:reel|p))?)\/([\w-]+)\/?$/;

/** Strip query strings and normalize Instagram reel/post links to https://www.instagram.com/<reel|p>/<id>/. */
export function normalizeInstagramUrl(url) {
  if (!url) return '';
  const trimmed = url.trim().split(/[?#]/)[0];
  const match = trimmed.match(REEL_PATH);
  if (!match) return trimmed;
  const [, kind, token] = match;
  if (kind.startsWith('share')) return 'https://www.instagram.com/' + kind + '/' + token;
  return 'https://www.instagram.com/' + (kind === 'p' ? 'p' : 'reel') + '/' + token + '/';
}

export function isValidInstagramReel(url) {
  return REEL_PATH.test(normalizeInstagramUrl(url));
}

/** [{url, caption, title}] for every reel in an Instagram saved_posts.json export; photos and repeats dropped. */
export function parseSavedPosts(data) {
  const items = [];
  const seen = new Set();
  for (const entry of Array.isArray(data) ? data : []) {
    const fields = Object.fromEntries((entry?.label_values || []).map(lv => [lv.label, lv.value || '']));
    const url = fields.URL || '';
    if (!url.includes('/reel/') && !url.includes('/reels/')) continue;
    const clean = normalizeInstagramUrl(url);
    if (seen.has(clean)) continue;  // a reel saved to two collections is listed twice
    seen.add(clean);
    items.push({ url: clean, caption: fields.Caption || '', title: fields.Title || '' });
  }
  return items;
}
