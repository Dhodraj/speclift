/**
 * A question a builder asked that the record did not answer. Kept in the port, so that a
 * rebuild's or a move's questions are worked to an answer instead of ending in a report file.
 */

/**
 * Open until the record answers it, or a person accepts leaving it with a reason, or it is
 * `beyond` the domain the record bounds on an open endpoint, where the endpoint's fence
 * answers it from real traffic instead (R-58).
 */
export type QuestionStatus = 'open' | 'answered' | 'accepted' | 'beyond';

export const QUESTION_STATUSES: readonly QuestionStatus[] = ['open', 'answered', 'accepted', 'beyond'];

export const isQuestionStatus = (value: string): value is QuestionStatus =>
  (QUESTION_STATUSES as readonly string[]).includes(value);

export type Question = {
  readonly id: string;
  /** Where it was asked, such as a rebuild or a move. */
  readonly from: string;
  readonly text: string;
  readonly status: QuestionStatus;
  /**
   * For `answered`, where the record now answers it; for `accepted`, why it is left; for
   * `beyond`, the open endpoint whose fence answers it, then `:` and why it is outside.
   */
  readonly resolution: string;
  /**
   * Who accepted leaving it: a person, or `delegated: <policy>` (R-86). Empty when unsigned
   * or not accepted.
   */
  readonly signed: string;
};

/** The open endpoint a `beyond` question names, or undefined. */
export const beyondEndpoint = (q: Question): string | undefined =>
  q.status === 'beyond' ? /^\s*([\w-]+)\s*:/.exec(q.resolution)?.[1] : undefined;

/** The heading a builder's reply puts its questions under, which it must have (R-57). */
export const QUESTIONS_HEADING = '## Questions the brief did not answer';

/**
 * What is under a report's questions heading, or undefined when it has none. `## Questions` and
 * `## Open questions` are read too: the reports written before the heading was fixed use them.
 */
export const questionsSection = (report: string): string | undefined => {
  const start = report.search(/^## (?:open )?questions/im);
  if (start < 0) return undefined;
  const rest = report.slice(start).split('\n').slice(1);
  const end = rest.findIndex((line) => /^## /.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n');
};

/** Whether the questions section says, in words, that the builder had none. */
export const saysNoQuestions = (section: string): boolean => /^[\s*_>-]*none\b/i.test(section.trim());

/**
 * The questions in a builder's report: each numbered item under its questions heading, whole.
 * An item runs on over indented lines, and over lines that follow it with no blank line between;
 * each is joined with a space, with bold removed (R-57), so what the builder assumed is not lost.
 */
export const questionsInReport = (report: string): readonly string[] => {
  const section = questionsSection(report);
  if (section === undefined) return [];
  const items: string[][] = [];
  let current: string[] | undefined;
  let afterBlank = false;
  for (const line of section.split('\n')) {
    const start = /^\d+\.\s+(.+)$/.exec(line);
    if (start !== null) {
      current = [start[1]!];
      items.push(current);
      afterBlank = false;
    } else if (line.trim() === '') {
      afterBlank = true;
    } else if (current !== undefined && (/^\s/.test(line) || !afterBlank)) {
      current.push(line.trim());
      afterBlank = false;
    } else {
      // A paragraph after the list is not part of its last item.
      current = undefined;
    }
  }
  return items
    .map((parts) => parts.join(' ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim())
    .filter((text) => text !== '');
};

export type QuestionProblem = { readonly id: string; readonly message: string };

export const questionProblems = (questions: readonly Question[]): readonly QuestionProblem[] => {
  const out: QuestionProblem[] = [];
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.id)) out.push({ id: q.id, message: 'the same id is used twice' });
    seen.add(q.id);
    if (q.status !== 'open' && q.resolution.trim() === '') {
      out.push({
        id: q.id,
        message:
          q.status === 'answered'
            ? 'marked answered with nothing saying where the record now answers it'
            : q.status === 'beyond'
              ? 'marked beyond the bounded domain with no endpoint or reason'
              : 'accepted as left unanswered with no reason',
      });
    }
  }
  return out;
};

/** The next free id, `Q-1` onward. */
export const nextQuestionId = (questions: readonly Question[]): string => {
  const used = questions
    .map((q) => Number(/^Q-(\d+)$/.exec(q.id)?.[1]))
    .filter((n) => Number.isFinite(n));
  return `Q-${(used.length === 0 ? 0 : Math.max(...used)) + 1}`;
};
