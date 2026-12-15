# Triage a sign-in alert

![The status command identifies the Mythos agent types. Opus delegates a synthetic sign-in log to the analyst and returns its conclusion.](../delegate-to-mythos.gif)

The 23-second animation combines the default status response, checked in the plugin test kit,
with a real Claude Code CLI delegation. The run reported both `claude-opus-5-5` and
`claude-mythos-5-2`. The terminal layout, task description and timing are reconstructed.
The reply is shortened.

| Time | What happens |
| --- | --- |
| 0–5 s | `/mythos-subagents status` lists the two Mythos agents, their model and the routing mode. With routing off, other agent types keep their own models. |
| 5–11 s | The user asks Opus to send two synthetic events to `mythos-router:analyst`. |
| 11–16 s | Opus delegates the log to the read-only analyst. The two events are in the prompt, so the analyst needs no files. |
| 16–23 s | Opus relays the assessment. A password was accepted at 09:41 and MFA was denied at 09:42. Those events alone do not establish a completed login. |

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
