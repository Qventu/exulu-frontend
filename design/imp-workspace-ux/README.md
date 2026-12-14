# Exulu IMP workspace changes

Both repositories use the branch `feature/imp-workspace-ux`. Start the backend and sync its core schema before switching the frontend. The frontend reads the new nullable `agent_sessions.waiting_for_approval` field, the personal favourites and agent access queries, and the meeting control mutation. Existing sessions acquire an approval state on their next answer.

## What to try

| Surface | Change | Check |
| --- | --- | --- |
| [Home](images/home-1440.png) · [phone](images/home-390.png) · [dark](images/home-dark.png) | Saved artifacts, projects and active agents lead. Recent chats show the task first. Operational exceptions remain visible and totals fold into Activity. | Open a saved app with one click. Unstar and undo. Try a new user without stars and an account with a default agent. Login, external destinations and the existing Home gate stay in place. |
| Search and chat | ⌘K or Ctrl+K accepts artifact titles and share names. Agent results start a chat. Configure appears separately for writable agents. The history sidebar puts personal pins above recent conversations. Favourites stay on Home and the respective library pages. | Open a project, start an agent and resume a specific conversation. Pin an older chat from search, reload and unpin it. No new session should be saved until the first send. Search reads the authorised overview on demand. Older library backends expose at most 500 entries and a link to the library. |
| [Artifact library](images/lib-1440.png) · [phone](images/lib-390.png) | Table columns respond to the library width. Titles have up to two lines, with the full name in details. Reduced layouts keep sort and row menus. The signed-in app viewer can display the title and description above the bound conversation. | Try a tagged item and a spreadsheet template. Open details, sort on a hidden column, replace a file and confirm the star and menu do not open the app. |
| [Web search](images/approval-1440.png) · [phone](images/approval-390.png) | A single decision can cover multiple pending searches. The card identifies Perplexity and shows the queries. The chat displays browser grants and a revoke control. A blocked save produces a warning. | Test one search, then two in parallel, reload, revoke, start another session and repeat inside an artifact. Verify the decision applies to the intended session only. |
| Agent editor | Internet Search has an optional automatic search switch, off by default. It affects everyone using that agent. Other tools and memory retain their own rules. A server log records the actor, agent, time and saved setting. | Save the switch, start a new chat, check the disclosure and switch it off again. Use a fresh chat without a browser grant when verifying the default. |
| Transcriptions | Owners and super-admins can edit or cancel a scheduled bot, request a live exit and check status. A pending leave keeps the recording eligible for review. | In a test meeting, move one booking and verify its provider ID is unchanged. Check the original and new starts are at least ten minutes away. Try a late edit, cancellation, a timeout and a departure followed by delayed events. Verify the captured portion reaches review with the intended sharing settings. |
| Users | Role choices explain what they allow. Super-admins can inspect a saved internal account's workspace agents and configuration access. | Compare the preview against a test login. Verify tool and knowledge access independently. The preview uses database-backed agents and saved role, team and object grants. |

**Before a private discussion, wait for a confirmed departure and check the meeting participant list if the status is uncertain.** A request to leave can succeed before the provider reports that the bot is gone. This flow uses direct Recall bookings. See [scheduled updates](https://docs.recall.ai/reference/bot_partial_update), [scheduled cancellation](https://docs.recall.ai/reference/bot_destroy), [live removal](https://docs.recall.ai/reference/bot_leave_call_create) and [status events](https://docs.recall.ai/docs/bot-status-change-events).

## Pilot and guide

Ask a new participant to find the workflow from Home with and without a star. Record the first destination type and time to the intended open. Then have them resume an analysis and explain when a tool is waiting for them. Use sample material. Avoid recording prompts, meeting URLs or credentials.

The workflow owner can put the verified guide in the agent’s localised welcome message. Include a task name, a link accessible to the intended audience, the owner and the date of the last successful walkthrough. Verify the actual app, agent and output against one current run before publishing. No customer guide or workspace content is included here.

## What was measured locally

The images show the production React components with synthetic data, simulated navigation and a 257 px allowance for the open desktop sidebar. Chromium ran German light and English dark layouts. There was no page overflow or collision between artifact title links and visible row buttons in these fixtures. The compact sort menu and Activity disclosure opened with the keyboard.

| Viewport width | Tagged title link before | Tagged title link after |
| --- | ---: | ---: |
| 1,280 | 0 px | 393 px |
| 1,366 | 0 px | 319 px |
| 1,440 | 0 px | 265 px |
| 1,536 | 0 px | 361 px |
| 390 | 111 px | 192 px |

Other widths checked were 320, 640, 768 and 1,024 px, plus a collapsed sidebar at 1,440 px. These are component checks. Live provider behaviour, account-specific permissions, large workspace performance and the pilot tasks still need verification in a test deployment.
