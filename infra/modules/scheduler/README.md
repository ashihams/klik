# scheduler

Stage 7. EventBridge Scheduler group `klikn-reminders`, invoke role, reminder-worker Lambda, and a Standard Step Functions state machine.

Runtime code creates and deletes one-time schedules in that group. The worker starts the state machine. The Twilio status Lambda completes the wait-for-task-token step. Log retention is 3 days.
