## subagent-models

Subagents inherit the session's model unless the Agent call sets `model`. Set it on purpose.

- `haiku`: searches, file lookups, read-only reviews and reading (Explore-style work).
- `sonnet`: most implementation and analysis work.
- Leave a model unset only when the task needs the session's own model.
