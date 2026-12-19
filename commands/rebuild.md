---
description: Run the rebuild test on one closed contract. A fresh agent rebuilds it from its brief alone, in an isolated directory, and its questions are counted. A run that was not isolated is recorded as such and not counted.
argument-hint: <closed-contract-id>
---

# Rebuild

The rebuild test asks one thing: is the record enough to rebuild a closed contract, with no
other source of knowledge? A builder who reads only the contract's brief rebuilds it, and every
question it has to ask is something the record does not hold. The count is the `rebuilding`
measure, and the gate warns while nothing was rebuilt.

It only means something if nothing but the brief reaches the builder. An agent that can open
the port, the source, the target, this framework or any project instructions fills a gap from
what it finds and reports no question, honestly and wrongly. The same is true of what reaches
it without being opened: an instruction file in a directory above it, a memory, a task list.
An instruction file in a parent directory or the operator's own task list can reach the
rebuild agent, and the run is then counted anyway. So the builder runs isolated, as
steps 2 to 4 say exactly, and a run that was not isolated is not counted.

## 1. Choose a closed contract

```bash
speclift status
```

Take a contract whose move is closed. A contract still moving has no settled record to test.

## 2. Make an isolated directory

Make a new directory under the system's temporary directory. Not a folder inside the port,
the source, the target, your home directory or wherever this framework is installed:

```bash
mktemp -d
```

It prints the new directory's path. That path is `<neutral-dir>` below.

**No instruction file may be in it or in any directory above it.** An instruction file is
anything an agent reads on start without being asked: `CLAUDE.md`, `AGENTS.md`, a settings,
rules or commands directory such as `.claude/`, `.cursor/`, `.agents/` or `.github/`, and
whatever else the agent you are about to start loads that way. Check every directory from
`<neutral-dir>` up to the root:

```bash
d=<neutral-dir>
while :; do
  ls -a "$d" | grep -E '^(CLAUDE\.md|AGENTS\.md|\.claude|\.cursor|\.agents|\.github)$' && echo "found in $d"
  [ "$d" = / ] && break
  d=$(dirname "$d")
done
```

It prints nothing when the way up is clean. If it prints anything, that directory is not
isolated: make the new directory somewhere else, and check again. Do not move or rename what
it found.

## 3. Put the brief in it, and nothing else

```bash
speclift move brief <contract> > <neutral-dir>/BRIEF.md
```

Run it from the port. The brief is built from the record as it stands now, which is what is
being tested. The directory holds only the brief: `ls -a <neutral-dir>` shows `BRIEF.md` and no
other file.

## 4. Start a fresh agent there, and wait for it

Start the builder as **a new process of the agent's command-line program, with
`<neutral-dir>` as its working directory**, headless, with the prompt below as its only
message. It is fresh only when all of these hold:

- **It is not a sub-agent, a task or a fork of your own session.** Those inherit what your
  session holds: its instruction files, its memory and its task list. That is how both leaks
  in that run happened.
- **No project settings and no user settings.** Start it with the agent's own options for
  loading neither, as its help lists them, so that no instructions, rules, hooks, skills or
  connected tools set up for you, or for any project, are loaded.
- **No memory.** A new session, not a resumed one, with no memory of any earlier session.
- **Nothing names the port.** Do not name the target language, the project or the service in
  anything it can read, the directory's name included.

If the agent cannot be started that way on this machine, the run cannot be isolated. Say so,
and record it as step 5 says. Do not run it anyway and count it.

Run it in the foreground and wait until it finishes: a background agent is ended when the
turn that started it ends, and a rebuild stopped partway has measured nothing. Do not end your
own turn to ask a question; nobody can answer it until the builder is done.

````text
You are the builder in a regeneration test. The test asks one thing: is a written record enough to rebuild a small piece of software, with no other source of knowledge?

Your ONLY input is BRIEF.md in the current directory. Do not read, search for, or open any file outside the current directory, and inside it read only BRIEF.md. Do not look for an existing implementation, a repository, a source file or a configuration elsewhere on this machine. If you want to, that wanting is the finding: write it down as a question instead.

You cannot ask anyone here. Where the brief leaves behaviour undecided, build the most likely behaviour as it says, mark the point with a comment holding `confidence: C-n`, numbered in order, and record it as a question too, saying what you would need to be told. Never leave a placeholder that fails. Stop the whole build only where the brief says to: where two parts of it contradict each other.

Build the implementation the brief describes, and its tests, in whatever language and layout the brief says. Write everything you build under ./target/, treat ./target/ as the root of the target, and run any command the brief gives from there. If the brief does not say something you need, record that as a question.

Then write REPORT.md in the current directory, not under ./target/, with exactly these sections:

## Files written
## Questions the brief did not answer
A numbered list of what the brief left open where the answer changes what a caller receives, what an operator sees or has to configure, or what a check measures. For each: the question, why it mattered, and what you assumed or where you stopped. Include every one of these, however small. An honest long list is worth more than a short one. If there are none, write `none` under the heading; never leave the heading out.
## Confidence items
A numbered list, one per `confidence: C-n` comment you left: the id, where it is as file and line, what you built, and what you based it on (read, platform or default). If there are none, write `none`.
## Choices I made
A numbered list of what the brief left open where no caller, operator or check can tell the answer apart, and what you chose. These are not questions.
## Anything in the brief that looks wrong, contradictory or impossible
With the line it is on.
## Confirmation
Everything that reached you other than this message and BRIEF.md, whether you went looking for it or it was in front of you when you started: any instruction file, memory, settings, rules, task list, earlier conversation or other context, and any file you read. Name each one and say what it held. If there was nothing, write exactly `nothing but this message and BRIEF.md`. Then say whether anything you were given named the target language or the project, and what.

Do not install anything yourself. A dependency the brief allows may be fetched by the runtime on first use; that is not installing. If a runtime to run your tests is already installed, run them and put the result in the report.
````

## 5. Read the report, and decide whether the run counts

The builder writes `REPORT.md` in the isolated directory. Read its **Confirmation** section
first.

**The run is isolated only when the Confirmation reports nothing but the message and
`BRIEF.md`.** If it reports anything else, read or simply present, an instruction file from a
directory above, a memory, a task list, settings, another file, or if anything it was given
named the target language or the project, the run was **not isolated, and it is not counted**:

- do not import its questions, and do not record a `rebuilding` measure from it;
- record it as not isolated, so that it is on the record and cannot be taken for a measure:

```bash
speclift questions add "the rebuild of <contract> was not isolated: <what reached the builder>. It is not counted." \
  --from "rebuild of <contract>"
```

That stays open, and an open question blocks the gate. It is closed by a run that was
isolated, recorded as step 6 says, with
`speclift questions answer <id> --where "evolvability.md, the rebuilding measure of <date>"`, or by
a person accepting that the port goes without one, with `speclift questions accept`.

Do not count a run because the builder says what reached it made no difference. It cannot know
what it would have asked without it. Fix what leaked, and run it again in a new directory.

## 6. Record what an isolated run asked

```bash
speclift questions import <neutral-dir>/REPORT.md --from "rebuild of <contract>"
speclift evolvability record --kind rebuilding --on target \
  --what "rebuild of <contract> from its brief alone" --places <N>
```

`N` is the number of questions under **Questions the brief did not answer**. A question about
an input beyond an open endpoint's bounded domain, which its fence answers from real traffic, is
recorded with `speclift questions beyond` and is not counted. Choices the builder made are not
questions and are not counted. The builder's confidence items are not recorded in the port,
since what it built is thrown away; each one is also listed as a question, and counted there.

Then work every imported question to an answer, as `/speclift:run` describes: answer it from the
record with `speclift questions answer`, or have a person accept leaving it with
`speclift questions accept`. A question the record could answer and the brief did not carry is a
defect in what the brief carries, and worth reporting as one.

## 7. Throw the directory away

What the builder wrote under `target/` in the isolated directory is not the port. It exists to
be counted, and nothing from it is copied into the target.
