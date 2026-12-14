// Checkbox lines in pad text: a line that starts with "[ ]" or "[x]" (optionally after "- ")
// shows as a tappable checkbox on the bubble. The text itself stays the truth.

export interface PadLine {
  /** null for a plain line, otherwise whether the box is ticked. */
  check: boolean | null;
  /** The line text without the checkbox marker. */
  text: string;
}

const CHECK = /^(\s*(?:[-*]\s+)?)\[( |x|X)\](?:\s|$)(.*)$/;

export function parsePadLines(text: string): PadLine[] {
  return text.split('\n').map((line) => {
    const m = CHECK.exec(line);
    if (!m) return { check: null, text: line };
    return { check: m[2] !== ' ', text: m[3] };
  });
}

export function hasChecks(text: string): boolean {
  return parsePadLines(text).some((l) => l.check !== null);
}

/** Flips the checkbox on one line. Returns the text unchanged when that line has no checkbox. */
export function toggleCheckLine(text: string, index: number): string {
  const lines = text.split('\n');
  const line = lines[index];
  if (line === undefined) return text;
  const m = CHECK.exec(line);
  if (!m) return text;
  const box = m[2] === ' ' ? '[x]' : '[ ]';
  lines[index] = `${m[1]}${box}${m[3] ? ' ' + m[3] : ''}`;
  return lines.join('\n');
}
