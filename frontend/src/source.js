export function reelTitle(reel) {
  return reel.extracted_json?.core_topic || reel.title ||
    (reel.status === 'unsupported_format' ? 'Instagram post' : 'Instagram Reel');
}

export function takeawayPoints(text) {
  return typeof text === 'string' ? text.split(/\r\n|\r|\n/).map(line => line.trim()).filter(Boolean) : [];
}

// Only turn addresses present in the source into links. Never infer destinations from tool names.
export function sourceReferences(...parts) {
  const text = parts.filter(Boolean).join('\n');
  const links = new Set();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"\x60]+|(?<![\w./])github\.com\/[\w.-]+\/[\w.-]+/gi)) {
    let url = match[0].replace(/[.,;:!?\]}]+$/, '');
    if (url.endsWith(')') && !url.includes('(')) url = url.slice(0, -1);
    if (!/^https?:/i.test(url)) url = 'https://' + url;
    if (URL.canParse(url) && !new URL(url).username) links.add(url);
  }
  return [...links];
}

export function resourceNames(reel) {
  const items = reel.extracted_json?.tools_or_resources || [];
  return [...new Set(items.filter(t => !/https?:\/\//i.test(t)))];
}
