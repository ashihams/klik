# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, no app and no browser: everything happens on the call.

Build spec: [docs/SPEC.md](docs/SPEC.md). Amazon Connect architecture, deployment and open questions: [docs/CONNECT.md](docs/CONNECT.md). IAM roles: [docs/IAM.md](docs/IAM.md). Product notes from the earlier one-pager are in `klik spec.pdf`.

Klikn runs on **Amazon Connect**. The earlier Twilio + Nova Sonic + Fargate build is git tag `legacy-twilio`. The Connect stack is written and passes local checks but is not deployed: it needs an AWS account contracted with AWS Inc. (AISPL accounts cannot create Connect instances). Tag `v1-demo` only after the phone checklist passes.

## Architecture

```mermaid
flowchart LR
  Phone[Feature phone] --> DID[Connect US number]
  DID --> Flow[Inbound contact flow]
  Flow --> Profile[profile-lookup Lambda]
  Flow --> Lex[Lex V2 bot hi_IN / en_IN]
  Lex --> Agent[agent-turn Lambda]
  Agent --> Bedrock[Bedrock Converse]
  Agent --> Maps[Amazon Location]
  Agent --> DDB[DynamoDB]
  Agent --> Sched[EventBridge Scheduler]
  Agent -->|StartOutboundVoiceContact| Vendor[Vendor flow: shop Q&A]
  Agent --> Cap[Call-cap state machine]
  Flow -->|transfer| Contact[Contact, emergency contact or shop]
  Flow -->|hold loop| Events[vendor-events Lambda]
  Sched --> Worker[reminder-worker]
  Worker --> Sfn[Reminder state machine]
  Worker -->|StartOutboundVoiceContact| Rem[Reminder flow]
  Rem --> Result[reminder-result Lambda]
```

Lex turns speech and keypad presses into text. The agent-turn Lambda runs the conversation with a Bedrock model and the Klikn tools. Anything with a side effect (a shop call, a transfer, a reminder) is only proposed by the model; it happens when the caller presses 1.

## AWS services

| Service                                 | Use                                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| Amazon Connect                          | US number, contact flows, transfers, outbound shop and reminder calls         |
| Amazon Lex V2                           | Speech-to-text and keypad input, Hindi and Indian English locales             |
| Amazon Polly                            | Spoken replies (Kiara, generative)                                            |
| Amazon Bedrock                          | Conversation and tool use through the Converse API (Nova Lite by default)     |
| AWS Lambda                              | Code hook, flow helpers, reminder worker                                      |
| Amazon Location geo-places / geo-routes | Place search and walking routes                                               |
| DynamoDB                                | Users, contacts, reminders, call state, vendor checks, nav sessions, call log |
| EventBridge Scheduler                   | One-time reminder schedules                                                   |
| Step Functions                          | Reminder retry (one retry, then missed) and the call-length cap               |
| SSM Parameter Store                     | Plain config and the kill switch (no secrets in this stack)                   |
| CloudWatch + SNS                        | Logs (3 days), Lambda and state machine alarms                                |
| AWS Budgets                             | Monthly cost alarm                                                            |

## Setup

The ordered commands, with what each step costs, are in [docs/CONNECT.md](docs/CONNECT.md#ordered-commands-nothing-here-has-been-run). In short:

```bash
npm install
npm run build
npm test
make connect-build     # flow templates + Lambda zips
```

Then bootstrap the state bucket, fill `infra/environments/connect/terraform.tfvars` from the example (set `vendor_number_override` to your own phone so shop checks never dial a real shop), apply, run `scripts/connect/release-bot.sh`, put the printed `lex_bot_alias_id` in `terraform.tfvars` and apply again.

Copy `.env.example` to `.env` for the scripts. Git ignores `.env`. Never commit secrets.

### Seed and check

Fill `.env` with `SEED_USER_PHONE`, `SEED_DAUGHTER_PHONE`, `SEED_EMERGENCY_PHONE`, optional `SEED_PIN`, and `DEFAULT_CITY` / `DEFAULT_AREA`, then:

```bash
npx tsx scripts/demo-ready.ts
```

It reads the Connect Terraform outputs, seeds the demo user, contacts and a reminder when AWS and tables are ready, and prints the phone checklist.

### Maps compare

```bash
npx tsx scripts/maps-compare.ts
```

Keep Amazon Location when 8 of 10 fixture queries resolve.

## Landing page and dashboard

```bash
npm run dashboard
```

This opens http://localhost:5173. The landing page leads to a three-step setup (caller, home area, emergency contact). The setup saves the user in this browser only, then shows the dashboard. Dashboard figures are sample data seeded from the phone number until a call log API exists. Optional env: `VITE_DEMO_LINE` (E.164 demo number) and `VITE_CONTACT_EMAIL`.

## Steps outside Terraform

- `scripts/connect/release-bot.sh`: builds the Lex locales, creates a bot version, creates or updates the alias `live` with the agent-turn code hook, and associates it with the Connect instance.
- `scripts/connect/unrelease-bot.sh`: reverses that before `terraform destroy`.
- Console: enable Bedrock model access for `agent_model_id`; optionally the Lex Advanced speech model and the agentic voice Katie (see docs/CONNECT.md).

## Demo script

Use your own phones. Do not call real shops.

1. Call the Klikn number from the seeded user phone. Expect a Hindi greeting and "press 9 to repeat".
2. Ask for a nearby chemist. Confirm the shop check with 1 and wait on hold. After the summary, press 1 to be connected, or 2 for the next shop.
3. Say "meri beti ko phone lagao". Press 1 to be connected, or 2 for the next match.
4. Press 0 for emergency. Confirm with 1. Enter the PIN and # if one is set.
5. Create a reminder and confirm with 1. At the time, Klikn calls back: press 1 when done, 2 to snooze ten minutes, 9 to repeat.
6. Ask for walking directions. Confirm destination and landmark with 1. Ask for the next step. Press 9 to repeat.

Local checks that do not need a phone:

```bash
npx tsx scripts/nav-sim.ts
npx tsx scripts/rate-limit-check.ts
npx tsx scripts/fire-reminder.ts +91XXXXXXXXXX seed-reminder
```

Emergency stop: `sh scripts/kill-switch.sh` (every call says goodbye and hangs up within 30 seconds); `sh scripts/kill-switch.sh off` to resume.

## After judging

```bash
make connect-destroy
terraform -chdir=infra/bootstrap destroy
```

## Limitations and roadmap

- Automated calls to real businesses are a compliance problem in India. The demo uses your own test phones.
- Outbound calls from Connect us-east-1 to India (+91) need a country allowlist support case.
- The number is a US DID, so Indian callers pay for an international call.
- No call recording. Transcripts are not stored or logged.
- Google Calendar and People sync stayed on the cut line. Profile setup is `scripts/seed.ts`.
- Roadmap: an Indian number, more languages, transit directions.

## Behaviour notes

- Shop check: the shop call is capped at `VENDOR_QA_MAX_SECONDS`; a shop that does not answer in 40 seconds counts as no answer.
- Transfers (contact, emergency, shop) are capped at `DEMO_MAX_BRIDGE_SECONDS` after the ring time.
- Directions: steps stay under 15 words; off-route is `NAV_OFF_ROUTE_METERS` (default 150).
- Limits: daily shop checks, transfers and reminders use atomic counters on the users row. Three wrong PINs lock emergency calling for the rest of the day.
