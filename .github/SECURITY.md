# Security

## Reporting a problem

Do not open a public issue for a security problem. Report it privately: open
the **Security** tab of this repository and select **Report a vulnerability**.

## What counts

SpecLift installs agent commands that run with your permissions, and those
commands can send probes to a live system. Report any of these:

- A command that tells an agent to run, download or send something the user did
  not ask for.
- A probe sent outside the probe allowance in `project.md`, or a probe the CLI
  accepts without a named approver.
- A write outside the port's folder, or a network call that the documentation
  does not mention.
- A secret, token, private path or real system's data committed to the
  repository.

## Supported versions

Only the latest commit on `main` gets fixes.
