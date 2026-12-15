# Analytics journey

The super-admin route `/analytics` opens the mountain. Each stop updates the finding, trend and team comparison. Team bars act as filters. A second click restores all teams. The arrows, arrow keys and horizontal swipes move the climber. The trail respects reduced motion.

| Destination | Scope |
| --- | --- |
| `?section=adoption&group=teams` | Internal accounts by current team and active weeks |
| `?section=adoption&group=users` | People in the chosen team, including those with no observations |
| `?section=adoption&group=projects` | Contributors returning to the same project in another week |
| `?section=agents` | Return to the same agent and, when licensed, votes submitted during the period |
| `?section=usage` | Existing LiteLLM usage explorer and independent streaming savings |
| `?section=follow-ups` | Plans, baselines and review notes saved locally per admin and browser origin |

Existing links with a usage dimension, range, view, measure or legacy type open the usage explorer. Session Optimizer remains at `/session-optimization` and is linked from Analytics. Companion Server remains at `/companion` and is linked from Artifacts. Both remain discoverable through the command palette.

## How to interpret the data

Use the four complete Monday–Sunday weeks before this week, in UTC. The denominator is current internal accounts created by the beginning of each window. Exclude API accounts and external users. Unassigned people count in the workspace total. Changes compare accounts present at the start of both periods. Team membership reflects today's roster, so an organizational change can affect past results.

- Active means a recorded internal streaming chat with a text answer. Returning requires activity in two separate weeks, regular use in three. Power users need all four weeks, twelve distinct days and three observed capabilities including chat.
- The eight overlapping four-week points require eleven weeks of history. Partial periods use recorded days only. A missing observation can mean missing instrumentation. A zero-use account cannot establish that the person has never tried AI.
- Project and agent denominators are their distinct contributors. Each person must return within that same scope. The headline deduplicates people across rows. The project is taken at the beginning of the request, so a project created during an answer can first receive credit on a later request.
- Savings use the workspace-wide `sessionOptimizationSavings(days: 30)` report including today. The electricity range is an estimate of avoided use. It does not measure total power consumption. These numbers stay independent of team selection and the LiteLLM date range.

## Rollout

Deploy the matching backend first, including the Stage 3 savings fields. There is no new query, endpoint or database migration. The existing tracking table stores `imp_chat_day_v1` for one UTC day, person, project, agent and combination of capabilities. The label is a JSON array containing the agent ID followed by sorted capability names. The writer excludes failed or aborted streams, guests, external users, API accounts, companion traffic, routine and channel sessions, pending approvals and tool-only output. No prompts, answers, file names or feedback text enter the report. Generic tracking mutations require super-admin access. The new observations are filtered out of non-admin reads.

The first observation is a conservative start date. Until there is an observed day in a completed week, a clearly labelled historical view can use `optimization_input_tokens` for streaming activity. That data can include automation and incomplete answers. Project and power-user attribution are unavailable in that view. The two sources never contribute to the same report. Missing history produces an empty state.

The page reads paginated GraphQL metadata and aggregates it in the admin browser. A large workspace should measure payload size and load time before wide rollout. Follow-ups are private to the current browser and are lost if site storage is cleared. They send no messages.
