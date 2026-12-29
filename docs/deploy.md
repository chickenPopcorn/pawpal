# Deployment

[← Back to the README](../README.md)

The production output is the static `dist/` directory. GitHub Pages deployment is
prepared for **https://piano.pollos.us/**: the Pages workflow validates and deploys
pushes to `main`, and Cloudflare supplies the subdomain’s DNS record. See
[the GitHub Pages setup](github-pages.md) for the one-time repository settings,
exact DNS record, HTTPS and verification steps. **Deployment is pending**; these
changes do not enable Pages or update DNS on their own.

The build reads the two Supabase values from the repository's GitHub Actions
variables; see [Supabase setup](accounts.md#supabase-setup).

The separate checks workflow still uploads `dist/` and `.openai/hosting.json` as a
`cadence-static` artifact. That manifest remains available for ChatGPT Sites;
the earlier Sites registration attempt returned `Project owner is not linked to
an account`, with no deployed URL.

## Merge queue for `main`

The `project main` ruleset requires `test-and-build` (the checks workflow) and
`Codex review gate` (a commit status from the Codex review gate workflow). Both
also report on a merge queue's merge commits. The checks workflow runs on
`merge_group`, and skips push runs on the queue's `gh-readonly-queue/*`
branches, which would repeat it. A pull request joins the queue only after its
own Codex review gate passed. The gate can change while the pull request waits,
so `codex-merge-group.yml` reads the pull request's gate again when the queue
builds its merge commit and copies that state there; anything but success drops
it from the queue. A review requested after that read can still finish after
the merge, so take a pull request out of the queue before asking for another
review. That workflow runs on `merge_group` only. A job skipped on pull
requests would leave a check run on the pull request that could stand in for
the real gate.

The queue is not enabled yet. Merge these workflows into `main` first, then a
repository admin turns it on:

1. Open **Settings → Rules → Rulesets → project main**.
2. Turn on **Require merge queue**. Choose **Squash** as the merge method, as
   the history uses, and keep **Only merge non-failing pull requests** on. The
   other defaults work; the status check timeout (60 minutes) leaves room for
   the `e2e` job's 20-minute limit.
3. Under **Require status checks to pass**, keep `test-and-build` and
   `Codex review gate`. Add `e2e`, from the E2E tests workflow
   (`.github/workflows/e2e.yml`), with GitHub Actions as its source. Add it
   only once that workflow is on `main`, or the queue waits for a check that
   never runs. On pull requests the `e2e` job is skipped, which lets them into
   the queue; the browser suite then runs on the queue's merge commit.
4. Save the ruleset. Pull requests then show **Merge when ready**, which adds
   them to the queue.

## Review gate triggers

The Codex review gate uses GitHub's public repository defaults. When **Practice
engine checks** is requested for a pull request, a read-only job looks up the
open PR targeting `main` by source repository, branch and commit. This also
works when GitHub omits the PR list on a fork run. A missing or ambiguous
match skips publication. Push and merge group runs are ignored.

The publisher checks the current PR head again before writing a status. Both
jobs use default-branch code. They do not load the PR's artifacts, caches or
scripts. Keep the workflow name and the path in `resolveReviewPull` in sync
when renaming `.github/workflows/checks.yml`. The trigger covers opening,
reopening, new commits, ready-for-review and edits, including base changes.
Editing a PR description can therefore start another build.

Review comments refresh the same gate as results arrive. To recheck a PR
manually, run **Codex review gate** on the default branch with the PR number.
This rechecks the existing reviews. It does not request a new review or
override a failing result.

## Security review receipts

Some Codex Security Review runs complete with blank findings flags in the
summary and publish their explicit result as a PR conversation comment. The
gate accepts the known “no security issues” receipt only from the verified
Codex app, within the current security run's recorded time window. GitHub must
resolve the receipt's abbreviated commit to the exact PR head, and every Codex
finding thread must be resolved. Edited, stale, contradictory or unrecognized
receipts do not pass. A completed review alone is insufficient.

Codex adds “Automatically triggered” to the heading when a requested Code
Review also starts a Security Review. The gate accepts that heading too.

Security Reviews that start on their own, when a PR opens or gets new commits,
usually post no receipt. Codex's explicit result is then its reaction to the
PR: 👀 while a review runs and 👍 “once all reviews finish with no findings”.
A reaction names no commit, so the gate accepts a 👍 only when all of these
hold:

- Both reviews completed on the exact PR head, after any newer request or
  retarget, and the Code Review recorded no findings.
- The 👍 is from the Codex app's account, is its only reaction, and is dated
  after both completions.
- Since the Security Review started, Codex published no review on that commit
  and, apart from its review summary, posted or edited no comment. The format
  does not matter.
- Every Codex finding thread is resolved.

The 👍 follows the completion by a few seconds. If it is missing, the gate
waits up to a minute and checks once more. After that it stays pending and its
description asks for an `@codex security review` comment. That comment is also
the way to continue when the Code Review had findings, even resolved ones,
because Codex then gives no 👍.

All status-writing runs execute the gate from the trusted default branch,
including manual dispatches. PR branch code never receives the status-writing
client.

## Verification

See [the verification record](verification.md) for checks run, limitations, and
the local hardware acceptance procedure.

Local Chrome verification confirmed automatic connection to the available USB MIDI
input after refresh, fullscreen autoplay, score seeking and the bear-paw guide.
This does not establish end-to-end physical-key timing or published-origin MIDI
compatibility. See the verification document for that distinction.
