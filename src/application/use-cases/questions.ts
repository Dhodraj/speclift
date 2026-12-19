/** Keep the questions builders ask in the port, and work each one to an answer. */
import {
  err,
  isOpen,
  isSealed,
  nextQuestionId,
  notFound,
  ok,
  QUESTIONS_HEADING,
  questionsInReport,
  questionsSection,
  refused,
  requirementsOf,
  saysNoQuestions,
  scenariosOf,
  type PortError,
  type Question,
  type Result,
  parseSignature,
  signatureProblem,
} from '../../domain/index.ts';
import type { ArtefactCodec, FileStore, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';

export type QuestionDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
};

const save = (deps: QuestionDeps, questions: readonly Question[]): Result<void, PortError> =>
  deps.files.write(deps.layout.questions, deps.codec.encodeQuestions(questions));

/** Add every question in a builder's report as an open question, and say how many. */
export const importQuestions = (
  deps: QuestionDeps,
  report: string,
  from: string,
): Result<readonly Question[], PortError> => {
  if (from.trim() === '') return err(refused('say where the questions came from, with --from.'));
  // A report with no questions heading is a list that was lost, not a builder with no
  // questions, so it is refused rather than recorded as none.
  const section = questionsSection(report);
  if (section === undefined) {
    return err(
      refused(
        `that report has no '${QUESTIONS_HEADING}' heading.`,
        "The builder's reply must have one, saying `none` when there are none, so ask the builder for it. " +
          'Nothing was recorded.',
      ),
    );
  }
  const found = questionsInReport(report);
  if (found.length === 0) {
    if (saysNoQuestions(section)) return ok([]);
    return err(
      refused(
        'under the questions heading there is neither a numbered list nor `none`.',
        'Each question is a numbered item. Nothing was recorded.',
      ),
    );
  }
  let all = readView(deps).questions;
  const added: Question[] = [];
  // A second attempt's report repeats the first attempt's questions, and a verifier imports it
  // again. Recording a question twice makes duplicates.
  // A reworded repeat is caught when the builder cites the recorded question's id, as the
  // builder's instructions ask: "(Q-120)".
  const known = new Set(all.map((q) => q.text.trim()));
  const ids = new Set(all.map((q) => q.id));
  for (const text of found) {
    const cited = [...text.matchAll(/\((Q-\d+)\.?\)/g)].some((m) => ids.has(m[1] as string));
    if (known.has(text.trim()) || cited) continue;
    known.add(text.trim());
    const q: Question = { id: nextQuestionId(all), from, text, status: 'open', resolution: '', signed: '' };
    added.push(q);
    all = [...all, q];
  }
  const saved = save(deps, all);
  return saved.ok ? ok(added) : saved;
};

/** Add one question by hand, such as a completion test that failed. */
export const addQuestion = (
  deps: QuestionDeps,
  text: string,
  from: string,
): Result<Question, PortError> => {
  if (text.trim() === '' || from.trim() === '') {
    return err(refused('a question needs its text and --from.'));
  }
  const all = readView(deps).questions;
  const q: Question = { id: nextQuestionId(all), from, text, status: 'open', resolution: '', signed: '' };
  const saved = save(deps, [...all, q]);
  return saved.ok ? ok(q) : saved;
};

const HELD_BACK = 'held back';

/**
 * The kind of place in the record an answer names by its first word, or undefined when it names
 * none: a file in the port, a case id, a mapping or a declared break, or a capture as
 * `capture <file>`. Free text such as `accepted: ...` names no place, and a question left with a
 * reason is `accepted`, not answered (R-57).
 */
export const placeNamed = (deps: QuestionDeps, where: string): string | undefined => {
  const clean = (w: string | undefined): string =>
    (w ?? '').replace(/[`'"]/g, '').replace(/[,;:.)]+$/, '');
  const words = where.trim().split(/\s+/);
  const token = clean(words[0]) === 'capture' ? clean(words[1]) : clean(words[0]);
  if (token === '') return undefined;

  const view = readView(deps);
  const row = view.ledger.rows.find((r) => (r.id as string) === token);
  if (row !== undefined) {
    return row.partition === 'held-out' && isSealed(view.ledger) && !isOpen(view.ledger) ? HELD_BACK : 'case';
  }
  if (view.contracts.some((c) => scenariosOf(requirementsOf(c)).some((s) => (s.id as string) === token))) return 'case';
  if (view.mappings.some((m) => m.id === token)) return 'mapping';
  if (view.project.declaredBreaks.some((b) => b.id === token)) return 'break';

  const file = token.replace(/#.*$/, '').replace(/:\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/, '');
  if (file === '') return undefined;
  // In the record, or as written from the port's directory, record folder first.
  return deps.files.exists(deps.files.join(deps.layout.root, file)) ||
    deps.files.exists(deps.files.join(deps.layout.cwd, file))
    ? 'file'
    : undefined;
};

/**
 * Close a question: answered where the record now says so, accepted with a reason, or beyond
 * the domain the record bounds, left to an open endpoint's fence. For `beyond` the resolution
 * is `<endpoint>: <why>`, and the endpoint must be declared with a fence.
 */
export const resolveQuestion = (
  deps: QuestionDeps,
  id: string,
  status: 'answered' | 'accepted' | 'beyond',
  resolution: string,
  /** For `accepted`: who accepted leaving it, a person or `delegated: <policy>` (R-86). */
  signed = '',
): Result<Question, PortError> => {
  const problem = signatureProblem(signed);
  if (problem !== undefined) return err(refused(`${problem}.`));
  // Leaving a question unanswered is a person's decision, so it is never taken unsigned (R-58, R-86).
  if (status === 'accepted' && parseSignature(signed) === undefined) {
    return err(refused('say who accepts leaving it unanswered, with --who NAME or --delegated POLICY.'));
  }
  if (resolution.trim() === '') {
    return err(
      refused(
        status === 'answered'
          ? 'say where the record now answers it, with --where.'
          : status === 'beyond'
            ? 'say which open endpoint fences it, with --endpoint, and why it is outside, with --why.'
            : 'say why it is left unanswered, with --why.',
      ),
    );
  }
  if (status === 'answered') {
    const place = placeNamed(deps, resolution);
    if (place === HELD_BACK) {
      return err(refused('--where names a held-back case, which nothing may name while the seal is shut.'));
    }
    if (place === undefined) {
      return err(
        refused(
          `--where '${resolution.trim()}' names no place in the record.`,
          'Start it with a file in the port (architecture.md section 7), a case id (contract:case), ' +
            'a mapping or break id (MAP-3, BRK-1), or a capture (capture captures/fine-amount.http). ' +
            'A question left with a reason is `speclift questions accept <id> --why`.',
        ),
      );
    }
  }
  if (status === 'beyond') {
    const endpoint = /^\s*([\w-]+)\s*:/.exec(resolution)?.[1];
    const fenced = readView(deps).discoveries.find(
      (d) => (d.endpoint as string) === endpoint && d.fence !== undefined,
    );
    if (fenced === undefined) {
      return err(
        refused(
          `'${endpoint ?? ''}' is not an open endpoint with a fence in discovery.md.`,
          'A question is beyond the bounded domain only where a fence will answer it from real ' +
            'traffic. Anywhere else it is answered in the record, or accepted with a reason.',
        ),
      );
    }
  }
  const all = readView(deps).questions;
  const found = all.find((q) => q.id === id);
  if (found === undefined) return err(notFound(`question '${id}'`));
  const updated: Question = { ...found, status, resolution, signed: status === 'accepted' ? signed.trim() : '' };
  const saved = save(deps, all.map((q) => (q.id === id ? updated : q)));
  return saved.ok ? ok(updated) : saved;
};
