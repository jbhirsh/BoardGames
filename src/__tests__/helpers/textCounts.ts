/**
 * How many elements read each text. It matches as Testing Library's `getByText` does: an element's
 * own text nodes, trimmed, runs of space as one. One walk answers for every name, where a
 * `getByText` per game walks the page once each.
 */
export function textCounts(root: ParentNode = document.body): Map<string, number> {
  const counts = new Map<string, number>();
  for (const el of root.querySelectorAll('*:not(script, style)')) {
    const own = [...el.childNodes].map((node) => (node.nodeType === Node.TEXT_NODE ? node.textContent : ''));
    const text = own.join('').trim().replace(/\s+/g, ' ');
    if (text) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return counts;
}
