export interface Line {
  text: string;
  check: boolean;
  done: boolean;
}

export function ensureLines(body?: Line[]): Line[] {
  return body && body.length
    ? body.map((l) => ({ text: l.text, check: l.check, done: l.done }))
    : [{ text: '', check: false, done: false }];
}

/** Enter: inserts a new line below, carrying the current line's checkbox setting. */
export function insertLineAfter(lines: Line[], index: number): { lines: Line[]; focus: number } {
  const cur = lines[index];
  const next: Line = { text: '', check: cur?.check ?? false, done: false };
  const out = [...lines.slice(0, index + 1), next, ...lines.slice(index + 1)];
  return { lines: out, focus: index + 1 };
}

/** Backspace in an empty line: removes it and focuses the line above. Never removes the last line. */
export function backspaceEmpty(lines: Line[], index: number): { lines: Line[]; focus: number } {
  if (lines.length <= 1) {
    return { lines: [{ text: '', check: false, done: false }], focus: 0 };
  }
  const out = [...lines.slice(0, index), ...lines.slice(index + 1)];
  return { lines: out, focus: Math.max(0, index - 1) };
}

export function toggleCheck(lines: Line[], index: number): Line[] {
  return lines.map((l, i) =>
    i === index ? { ...l, check: !l.check, done: l.check ? false : l.done } : l,
  );
}

export function toggleDone(lines: Line[], index: number): Line[] {
  return lines.map((l, i) => (i === index ? { ...l, done: !l.done } : l));
}

/** Converts leading `[] ` or `- [ ] ` into a checkbox line. */
export function applyPrefix(line: Line, text: string): Line {
  if (!line.check) {
    if (text.startsWith('[] ')) return { text: text.slice(3), check: true, done: false };
    if (text.startsWith('- [ ] ')) return { text: text.slice(6), check: true, done: false };
  }
  return { ...line, text };
}

/** Returns done/total checkbox count, or null if the note has no checkbox lines. */
export function checkCount(body?: Line[]): { done: number; total: number } | null {
  if (!body || !body.length) return null;
  let total = 0;
  let done = 0;
  for (const l of body) {
    if (l.check) {
      total++;
      if (l.done) done++;
    }
  }
  return total > 0 ? { done, total } : null;
}
