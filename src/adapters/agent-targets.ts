/**
 * Where each agent expects its commands, and how a person invokes them. Every agent gets the same
 * prompt text.
 */
export type AgentTarget = {
  readonly id: string;
  readonly label: string;
  readonly dir: string;
  readonly filename: (name: string) => string;
  readonly invoke: (name: string) => string;
};

export const AGENTS: readonly AgentTarget[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    dir: '.claude/commands/speclift',
    filename: (n) => `${n}.md`,
    invoke: (n) => `/speclift:${n}`,
  },
  {
    id: 'cursor',
    label: 'Cursor',
    dir: '.cursor/commands',
    filename: (n) => `speclift-${n}.md`,
    invoke: (n) => `/speclift-${n}`,
  },
  {
    id: 'copilot',
    label: 'GitHub Copilot',
    dir: '.github/prompts',
    filename: (n) => `speclift-${n}.prompt.md`,
    invoke: (n) => `/speclift-${n}`,
  },
  {
    id: 'agents',
    label: 'Generic, AGENTS.md convention',
    dir: '.agents/commands/speclift',
    filename: (n) => `${n}.md`,
    invoke: (n) => `read .agents/commands/speclift/${n}.md`,
  },
];

export const findAgent = (id: string): AgentTarget | undefined =>
  AGENTS.find((a) => a.id === id);
