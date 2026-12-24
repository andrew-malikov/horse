# Horse

A desktop client for Mattermost, built around threads.

- Group threads into spaces and save individual replies.
- Run bot actions and approve GitLab merge requests from chat.
- Check email, schedule meetings, and join calls.

## Install locally

On Apple silicon Macs, run this from the repo with [mise](https://mise.jdx.dev/).

```sh
mise trust
mise install
mise run install
open ~/Applications/Horse.app
```

## Threads and GitLab reviews

![A failed build, a proposed fix, and a GitLab merge request with pipeline status and approvals](assets/screenshots/threads.png)

## Ask an agent

Ask a local agent about any message. Follow up inline without posting to the channel.

![An agent explains why the nightly build failed](assets/screenshots/agent.png)

## Calendar and meetings

![Work week with today’s agenda and buttons to join each meeting](assets/screenshots/calendar.png)

## Search

Press **Shift** twice, type a query, then press **Tab** to search messages, channels, and people.

<img src="assets/screenshots/search.png" width="512" alt="Search results for build grouped by messages and people">
