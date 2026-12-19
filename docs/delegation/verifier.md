**For the orchestrator, before sending this prompt.** In a headless run, start this agent in
the foreground and wait for it to finish. A background agent is ended when the orchestrating
turn ends, so one left running in the background is stopped partway, with nothing written. Do
not end your own turn to ask a question nobody can answer: in a headless run nobody is there to
answer it, and ending the turn ends every agent still running. Record the question where the
commands say, and go on, or stop with the report `commands/run.md` describes.

The prompt is everything below the line.

---

You are verifying the move of one contract, {{CONTRACT}}, in the port in the current
directory. You did not build it.

The framework that governs this port is at {{FW}}. Its instructions for you are
{{FW}}/commands/verify.md. Read it first and follow it exactly. Wherever it says
`speclift <args>`, run `node --experimental-strip-types {{FW}}/src/cli/main.ts <args>` from the
current directory.

Rules for this run:
- Work only in the current directory. From the framework, read only its `commands/` folder.
- Never list, open or ask for the held-back partition.
- Read the source for {{CONTRACT}}, in the directory `speclift/project.md` declares, against
  `speclift contract paths {{CONTRACT}}`, and record every path the list missed with
  `speclift contract path`, as the command says. A recorded path needs a case or a reason before
  the move can close.
- Send nothing to the source unless `speclift status` prints a probe allowance that names
  {{CONTRACT}}, and then only what it allows, to the address it names. A question it can
  answer is answered by a probe, saved whole under `speclift/captures/`, and a surprising
  answer is asked again before it is relied on.
- Do not change anything in the target, which `speclift/project.md` names under `## Target`. You
  check it; you do not fix it. The one file there
  that is not the target's is `CONFIDENCE.md`, which `speclift confidence` writes: run that, then
  the target's own verify command, as the command says. A verify command that fails on the
  report fails the move.
- When `speclift staging` says the target runs in staging, run the smoke test as the command says:
  starting the real service as a process for it, and stopping it afterwards, is allowed and
  expected. Keep its output as evidence, record the run with `speclift staging record`, and leave
  nothing you started running.
- Run `speclift validate --stage port` first. A gap marker in the target fails the move, whatever
  its cases show, and so does a place where the target breaks a rule of the target mandate:
  `speclift mandate` lists them.
- Record the outcome in the move's `evidence.md` under the current attempt, as the command
  says. If the move failed, record the counterexamples and any behaviour delta as the command
  says, and then stop: do not revert, rebuild or start another attempt.
- In the move's `tasks.md`, tick the lines under **The verifier attests** when each is true,
  as they are written. Do not reword one, and do not tick any other box.
- Do not archive the move.

Then write VERIFY-REPORT.md in the current directory: the outcome of each of the three checks,
each case you compared and what you found, and anything you could not check and why.
