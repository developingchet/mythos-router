# Triage a sign-in alert

![The status command identifies the Mythos agent types. Opus delegates a synthetic sign-in log to the analyst and returns its conclusion.](../delegate-to-mythos.gif)

This 23-second reconstruction shows version 0.0.3 on Claude Code 2.1.348 after a
successful `/mythos-subagents verify`. It pairs the status display with a live delegation
using synthetic logs. The prompt and answer are shortened. The routing mode is off.
Verification is optional and may consume quota. A fresh session without a cached probe
shows unverified availability.

| Time | What happens |
| --- | --- |
| 0–6 s | Status shows the configured and effective model, last answer, routing mode and effort. |
| 6–11 s | The user asks Opus to send two synthetic events to `mythos-router:analyst`. |
| 11–17 s | Opus delegates the log to the read-only analyst. The two events are in the prompt, so the analyst needs no files. |
| 17–23 s | Opus relays the assessment. A password was accepted at 09:41 and MFA was denied at 09:42. Those events alone do not establish a completed login. |

## Try the same prompt

With [Mythos access and the plugin installed](../../README.md#before-you-install), start an Opus
session and check `/mythos-subagents status`. Then send this prompt.

```text
Use mythos-router:analyst to triage this synthetic sign-in log.
09:41 password accepted | 09:42 MFA denied.
Does this show a successful login? Answer in one sentence using only these events.
```

The status command shows the configured model. To see the model for a running subagent, open
`/tasks` before it finishes. A short check may finish before you get there. The model ID and effort
depend on the [plugin settings](../../README.md#options).
