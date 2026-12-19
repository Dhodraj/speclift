/**
 * Markdown primitives. Pure, and deliberately small. This is not a CommonMark implementation and
 * does not try to be.
 */
import { slugify } from '../../domain/shared/brand.ts';

export { slugify };

export type Section = {
  readonly level: number;
  readonly title: string;
  readonly slug: string;
  /** Text under this heading, excluding nested headings. */
  readonly body: string;
  /** Everything under this heading, nested headings included. */
  readonly content: string;
  readonly children: readonly Section[];
};

type RawHeading = {
  readonly level: number;
  readonly title: string;
  readonly line: number;
};

/** Fenced code is skipped, so a `#` inside an example is not read as a heading. */
const headings = (lines: readonly string[]): readonly RawHeading[] => {
  const out: RawHeading[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const fenceMatch = /^\s*(```|~~~)/.exec(line);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1] as string;
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const m = /^(#{1,6})\s+(.*)$/.exec(line);
    if (m !== null) out.push({ level: m[1]!.length, title: m[2]!.trim(), line: i });
  }
  return out;
};

export const parse = (markdown: string): readonly Section[] => {
  const lines = markdown.split('\n');
  const found = headings(lines);
  const roots: Section[] = [];
  const stack: { section: Section; children: Section[] }[] = [];

  found.forEach((h, index) => {
    const next = found[index + 1];
    const body = lines.slice(h.line + 1, next?.line ?? lines.length).join('\n').trim();

    let contentEnd = lines.length;
    for (let j = index + 1; j < found.length; j++) {
      if ((found[j] as RawHeading).level <= h.level) {
        contentEnd = (found[j] as RawHeading).line;
        break;
      }
    }

    const children: Section[] = [];
    const section: Section = {
      level: h.level,
      title: h.title,
      slug: slugify(h.title),
      body,
      content: lines.slice(h.line + 1, contentEnd).join('\n').trim(),
      children,
    };

    while (stack.length > 0 && (stack[stack.length - 1] as { section: Section }).section.level >= h.level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    if (parent === undefined) roots.push(section);
    else parent.children.push(section);
    stack.push({ section, children });
  });

  return roots;
};

export const flatten = (sections: readonly Section[]): readonly Section[] =>
  sections.flatMap((s) => [s, ...flatten(s.children)]);

export const find = (markdown: string, title: string): Section | undefined => {
  const want = slugify(title);
  return flatten(parse(markdown)).find((s) => s.slug === want);
};

/** Every section with this title. A document with two is a decode hazard. */
export const findAll = (markdown: string, title: string): readonly Section[] => {
  const want = slugify(title);
  return flatten(parse(markdown)).filter((s) => s.slug === want);
};

export const has = (markdown: string, title: string): boolean => find(markdown, title) !== undefined;

export const contentOf = (markdown: string, title: string): string =>
  find(markdown, title)?.content ?? '';

/** A line that continues the item above rather than starting something new. */
const continuation = (line: string): boolean =>
  line.trim() !== '' && !/^\s*([-*]\s|#{1,6}\s|\d+\.\s|>|\||```|~~~)/.test(line);

/** Field lists: `- key: value`, with wrapped values joined. */
export const fields = (block: string): Readonly<Record<string, string>> => {
  const out: Record<string, string> = {};
  let current: string | null = null;
  for (const line of block.split('\n')) {
    const m = /^\s*[-*]\s+\*{0,2}([A-Za-z][\w \-/]*?)\*{0,2}\s*:\s*(.*)$/.exec(line);
    if (m !== null) {
      current = slugify(m[1]!);
      out[current] = m[2]!.trim();
      continue;
    }
    if (current !== null && continuation(line)) {
      out[current] = `${out[current]} ${line.trim()}`.trim();
      continue;
    }
    current = null;
  }
  return out;
};

/**
 * The document without one section: its heading and everything under it, down to the next
 * heading at its level or above. Fenced blocks are not read as headings.
 */
export const withoutSection = (markdown: string, title: string): string => {
  const want = slugify(title);
  const out: string[] = [];
  let fence: string | null = null;
  let dropping = 0;
  for (const line of markdown.split('\n')) {
    const marker = /^\s*(```|~~~)/.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
    }
    const heading = fence === null && marker === undefined ? /^(#{1,6})\s+(.*)$/.exec(line) : null;
    if (heading !== null) {
      const level = heading[1]!.length;
      if (dropping > 0 && level <= dropping) dropping = 0;
      if (dropping === 0 && slugify(heading[2]!.trim()) === want) dropping = level;
    }
    if (dropping === 0) out.push(line);
  }
  return out.join('\n');
};

export const field = (markdown: string, sectionTitle: string, key: string): string =>
  fields(contentOf(markdown, sectionTitle))[slugify(key)] ?? '';

/** Bullets, with wrapped items joined. Italic-only lines are template guidance. */
export const bullets = (block: string): readonly string[] => {
  const out: string[] = [];
  let open = false;
  for (const line of block.split('\n')) {
    const m = /^\s*[-*]\s+(?!\[[ xX]\])(.+)$/.exec(line);
    if (m !== null) {
      const text = m[1]!.trim();
      if (text !== '' && !/^_.*_$/.test(text)) {
        out.push(text);
        open = true;
      } else {
        open = false;
      }
      continue;
    }
    if (open && continuation(line)) {
      out[out.length - 1] = `${out[out.length - 1]} ${line.trim()}`.trim();
      continue;
    }
    open = false;
  }
  return out;
};

/**
 * The first line of each item of prose in a block: every bullet and every paragraph that is
 * written as plain text. A heading and a rule are not items. Nor is what a template puts there
 * and nobody wrote: a paragraph wholly in italics, a fenced example, a comment, an empty bullet,
 * and a bullet that says `none`, alone or before its reason, which declares the list empty. A
 * bullet that opens "None of the error paths ..." says something, and is an item.
 */
export const proseItems = (block: string): readonly string[] => {
  const items: string[][] = [];
  let fence: string | null = null;
  let comment = false;
  let open = false;
  for (const line of block.split('\n')) {
    const marker = /^\s*(```|~~~)/.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      open = false;
      continue;
    }
    if (fence !== null) continue;
    if (comment || /^\s*<!--/.test(line)) {
      comment = !line.includes('-->');
      open = false;
      continue;
    }
    if (line.trim() === '') {
      open = false;
      continue;
    }
    if (/^#{1,6}\s/.test(line) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      open = false;
      continue;
    }
    const starts = /^([-*]|\d+\.)\s+/.test(line);
    if (starts || !open) items.push([line]);
    else items[items.length - 1]!.push(line);
    open = true;
  }
  return items
    .map((lines) => ({
      whole: lines.map((l) => l.trim()).join(' '),
      first: (lines[0] ?? '').replace(/^\s*([-*]|\d+\.)\s+/, '').trim(),
    }))
    .filter(({ whole, first }) => !/^_.*_$/.test(whole) && first !== '' && first !== '-' && !/^none(\s*[-:.,;]|$)/i.test(first))
    .map(({ first }) => first);
};

export type ChecklistItem = {
  readonly done: boolean;
  readonly text: string;
};

/** Every box, with the lines that continue it joined, so a box reads the same however it is wrapped. */
export const checklist = (block: string): readonly ChecklistItem[] => {
  const out: { done: boolean; text: string }[] = [];
  let open = false;
  for (const line of block.split('\n')) {
    const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (m !== null) {
      out.push({ done: m[1]!.toLowerCase() === 'x', text: m[2]!.trim() });
      open = true;
      continue;
    }
    const last = out[out.length - 1];
    if (open && last !== undefined && continuation(line)) {
      last.text = `${last.text} ${line.trim()}`.trim();
      continue;
    }
    open = false;
  }
  return out;
};

export type Table = {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
};

export const parseTable = (block: string): Table | undefined => {
  const lines = block
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|'));
  if (lines.length < 2) return undefined;
  const cells = (line: string): readonly string[] =>
    line
      .replace(/^\||\|$/g, '')
      // A cell may hold an escaped pipe, `\|`, which is part of the cell and not a divider.
      .split(/(?<!\\)\|/)
      .map((c) => c.trim());
  return {
    headers: cells(lines[0] as string),
    rows: lines
      .slice(1)
      .filter((l) => !/^\|[\s|:-]+\|?$/.test(l))
      .map(cells)
      .filter((r) => r.some((c) => c.length > 0)),
  };
};

export const renderTable = (
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string =>
  [
    `| ${headers.join(' | ')} |`,
    `|${headers.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

/**
 * Unanswered decisions. The framework refuses while one is open rather than choosing a default,
 * because on a port every default is a behaviour change nobody reviewed.
 */
export const openDecisions = (markdown: string): readonly string[] => {
  const out: string[] = [];
  const rx = /\[NEEDS (?:DECISION|CLARIFICATION):\s*([^\]]+)\]/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(markdown)) !== null) {
    const text = m[1]!.replace(/\s+/g, ' ').trim();
    out.push(text.length > 110 ? `${text.slice(0, 110)}...` : text);
  }
  return out;
};

export const isUnanswered = (value: string): boolean => /\[NEEDS/i.test(value);

/** Append to a named section, leaving the rest of the file untouched. */
export const appendTo = (markdown: string, title: string, text: string): string => {
  const lines = markdown.split('\n');
  const found = headings(lines);
  const want = slugify(title);
  const index = found.findIndex((h) => slugify(h.title) === want);
  if (index === -1) {
    return `${markdown.replace(/\s*$/, '')}\n\n## ${title}\n\n${text}\n`;
  }
  const target = found[index] as RawHeading;
  let end = lines.length;
  for (let j = index + 1; j < found.length; j++) {
    if ((found[j] as RawHeading).level <= target.level) {
      end = (found[j] as RawHeading).line;
      break;
    }
  }
  const before = lines.slice(0, end);
  while (before.length > 0 && (before[before.length - 1] as string).trim() === '') before.pop();
  return [...before, '', text.trim(), '', ...lines.slice(end)].join('\n');
};

/**
 * Put `body` under a heading, replacing whatever was under it. Where the document has no such
 * heading the section is added above the heading `before` names, or at the end when it has none.
 */
export const setSection = (markdown: string, title: string, body: string, before = ''): string => {
  const lines = markdown.split('\n');
  const found = headings(lines);
  const want = slugify(title);
  const index = found.findIndex((h) => slugify(h.title) === want);
  const block = (level: number): readonly string[] => [`${'#'.repeat(level)} ${title}`, '', body.trim(), ''];
  if (index === -1) {
    const next = before === '' ? undefined : found.find((h) => slugify(h.title) === slugify(before));
    return next === undefined
      ? `${markdown.replace(/\s*$/, '')}\n\n${block(2).join('\n')}`
      : [...lines.slice(0, next.line), ...block(next.level), ...lines.slice(next.line)].join('\n');
  }
  const target = found[index] as RawHeading;
  let end = lines.length;
  for (let j = index + 1; j < found.length; j++) {
    if ((found[j] as RawHeading).level <= target.level) {
      end = (found[j] as RawHeading).line;
      break;
    }
  }
  return [...lines.slice(0, target.line), ...block(target.level), ...lines.slice(end)].join('\n');
};

export const fill = (
  template: string,
  values: Readonly<Record<string, string>>,
): string =>
  template.replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
    Object.hasOwn(values, key) ? (values[key] as string) : whole,
  );

/** Labelled scenario lines: `- **WHEN** ...`, with wrapped values joined. */
export const labels = (block: string): ReadonlyMap<string, readonly string[]> => {
  const out = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of block.split('\n')) {
    const m = /^\s*[-*]\s+\*\*([A-Z][A-Z ]*)\*\*\s*:?\s*(.*)$/.exec(line);
    if (m !== null) {
      current = m[1]!.trim();
      const existing = out.get(current) ?? [];
      existing.push(m[2]!.trim());
      out.set(current, existing);
      continue;
    }
    if (current !== null && continuation(line)) {
      const existing = out.get(current) as string[];
      existing[existing.length - 1] = `${existing[existing.length - 1]} ${line.trim()}`.trim();
      continue;
    }
    if (line.trim() === '') continue;
    current = null;
  }
  return out;
};
