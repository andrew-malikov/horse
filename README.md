# Horse

A desktop client for Mattermost, built around threads.

Group related threads into spaces, read conversations side by side, and save individual replies.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/threads.png">
  <img src="assets/screenshots/threads-light.png" alt="The Launch space with two threads open side by side, one about cover art and one about offline maps">
</picture>

## Install locally

On Apple silicon Macs, run this from the repo with [mise](https://mise.jdx.dev/).

```sh
mise trust
mise install
mise run install
open ~/Applications/Horse.app
```

## Ask an agent

Ask a local agent about a message or an entire thread. Follow up privately and choose what to insert into your reply.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/agent.png">
  <img src="assets/screenshots/agent-light.png" alt="A private agent chat beside the mobile thread compares download sizes for three trails in a bar chart">
</picture>

## Review changes in chat

Run bot actions, check a GitLab pipeline, and approve a merge request without leaving the thread.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/review.png">
  <img src="assets/screenshots/review-light.png" width="424" alt="GitLab preview showing a successful pipeline, two approvals, and three changed files">
</picture>

## Search

Press **Shift** twice, type a query, then press **Tab** to search messages, channels, and people.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/search.png">
  <img src="assets/screenshots/search-light.png" width="584" alt="Search results for offline across four messages and the offline-beta channel">
</picture>

## Calendar and meetings

Check email, schedule meetings, and join a call from your agenda.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/calendar.png">
  <img src="assets/screenshots/calendar-light.png" alt="Work week with the offline maps invitation open, including guest responses, a link to the field test results, and the Join meeting button">
</picture>

<details>
<summary>Regenerate the screenshots</summary>

With the project dependencies installed, run `bunx playwright install chromium --only-shell` once, then `bun run screenshots`. Both themes use the same fictional workspace and a fixed clock. No Mattermost account is needed.

</details>
