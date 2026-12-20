# scheduler

EventBridge Scheduler group `<name>-reminders`, the role Scheduler assumes, the reminder-worker Lambda, and a Standard Step Functions state machine.

Runtime code (agent-turn, reminder-result) creates and deletes one-time schedules in that group. A schedule invokes the worker, which starts the state machine: place the Connect reminder call, wait up to `answer_wait_seconds` for the keypad answer (task token completed by reminder-result), retry once after `retry_after_seconds`, then mark the reminder failed. There is no SMS fallback. Log retention is 3 days.

The worker ARN is built from its name so the state machine and the worker can refer to each other without a cycle.
