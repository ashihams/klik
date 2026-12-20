# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, and no app.

Build spec: [docs/SPEC.md](docs/SPEC.md). IAM roles: [docs/IAM.md](docs/IAM.md). Product notes from the earlier one-pager are in `klik spec.pdf`. Where they disagree, `docs/SPEC.md` wins.

Stages 0 through 11 are written. The demo stack is applied in `ap-south-1`, with Bedrock in `us-east-1`, and `scripts/sonic-probe.ts` gets Hindi speech back from Nova 2 Sonic. The Twilio account is a trial account with **zero incoming numbers**, so a real keypad-phone call cannot run yet. Tag `v1-demo` only after that phone checklist passes.

Place names and route steps come back from Amazon Location in English. The Hindi system prompt tells Sonic to say them in Hindi, so there is no Amazon Translate step.

## Architecture

```mermaid
flowchart LR
  Phone[Feature phone] --> Twilio[Twilio Voice]
  Twilio -->|POST /twilio/voice| Api[API Gateway + Lambda]
  Api -->|TwiML Stream| Voice[ECS Fargate voice server]
  Voice -->|WSS /media| Twilio
  Voice --> Sonic[Amazon Nova 2 Sonic]
  Voice --> Maps[Amazon Location]
  Voice --> DDB[DynamoDB]
  Voice --> Sched[EventBridge Scheduler]
  Sched --> Worker[Reminder worker]
  Worker --> Sfn[Step Functions retry]
  Worker --> Twilio
  Twilio -->|POST /twilio/status| Api
  Voice --> CW[CloudWatch dashboard and alarms]
```

## AWS services

| Service                                 | Use                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| Amazon Nova 2 Sonic on Bedrock          | Hindi speech-to-speech, default voice `kiara`                                              |
| Amazon Location geo-places / geo-routes | Place search and walking routes                                                            |
| DynamoDB                                | Users, contacts, reminders, calls, vendor checks, nav sessions                             |
| ECS Fargate + ECR                       | Voice WebSocket server                                                                     |
| ALB + ACM                               | Public WSS when `enable_alb` is true                                                       |
| VPC + NAT Gateway                       | Private subnets and fixed outbound IP for the voice task when `enable_nat_gateway` is true |
| API Gateway + Lambda                    | Twilio voice and status webhooks                                                           |
| EventBridge Scheduler                   | One-time reminder schedules                                                                |
| Step Functions                          | Reminder retry, one retry, then SMS                                                        |
| SQS                                     | Call status events and DLQ                                                                 |
| SSM Parameter Store                     | Config strings and Twilio SecureStrings                                                    |
| CloudWatch                              | Logs, dashboard `klikn-demo-ops`, alarms                                                   |
| AWS Budgets                             | Monthly cost alarm                                                                         |

## Setup

Do these in order. Stop at the first step that fails.

### 1. Local tools

Install Node 20+, npm, Terraform >= 1.10, AWS CLI, Docker, and optionally `make`, `tflint`, and ngrok.

```bash
npm install
npm run build
npm test
```

Copy `.env.example` to `.env`. Git ignores `.env`. Put Twilio values there. Never commit secrets.

### 2. AWS credentials

The current machine credentials are invalid. Create a new access key in IAM, then:

```bash
aws configure
aws sts get-caller-identity
```

`get-caller-identity` must print your account. Until it does, skip every Terraform apply.

Check Nova 2 Sonic with a real invoke (`scripts/sonic-probe.ts`, step 9) instead of trusting the console. `authorizationStatus` can read `NOT_AUTHORIZED` while invocation works. Only enable the model in the Bedrock console for `bedrock_region` if the probe is denied.

### 3. Bootstrap the state bucket

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
terraform -chdir=infra/bootstrap output
```

Copy `state_bucket_name` into `bucket` in `infra/environments/demo/backend.tf`.

### 4. Demo Terraform

On Windows PowerShell:

```powershell
Copy-Item infra\environments\demo\terraform.tfvars.example infra\environments\demo\terraform.tfvars
```

On Git Bash or WSL:

```bash
cp infra/environments/demo/terraform.tfvars.example infra/environments/demo/terraform.tfvars
```

Edit `terraform.tfvars`:

- `owner` = your name
- `budget_alert_email` = your email
- `default_city` and `default_area` = the demo city, for example Jaipur / Malviya Nagar
- leave `voice_desired_count = 0` until the image exists
- leave `enable_alb = false` if you will use ngrok
- set `twilio_from_number` after you buy a Twilio number
- set `vendor_number_override` to your test phone so vendor checks never dial a real shop

```bash
terraform -chdir=infra/environments/demo init
node scripts/build-lambdas.mjs
terraform -chdir=infra/environments/demo apply
```

Confirm the SNS alarm email and the budget emails.

### 5. Secrets

`.env` must contain `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. The `.sh` scripts need Git Bash or WSL. Then:

```bash
sh scripts/set-secrets.sh
```

The script writes SSM SecureStrings and does not print secret values.

### 6. Twilio

1. Buy or claim a voice number. Trial accounts must verify every test phone.
2. Enable India in Voice Geographic Permissions.
3. Set the number voice webhook to `POST <api_url>/twilio/voice`.
4. Set the status callback to `POST <api_url>/twilio/status`.
5. Put the number in `.env` as `TWILIO_FROM_NUMBER` and in `terraform.tfvars` as `twilio_from_number`, then apply again.
6. Keep an Exotel account ready as a backup.

Check the account without printing secrets:

```bash
node scripts/check-twilio.mjs
```

### 7. Public voice URL

**ngrok path (`enable_alb = false`):**

1. Build the voice image or run the server locally on port 8080.
2. `ngrok http 8080`
3. Set `PUBLIC_API_URL` to the API Gateway URL, or to ngrok if the webhook is local.
4. Set `PUBLIC_VOICE_WSS_URL` to `wss://<ngrok-host>/media`.
5. For a local echo test only: `ECHO_MODE=1` and `node scripts/echo-local.mjs`.

**ALB path:** set `enable_alb = true` and `domain_name`, apply, then create the ACM DNS records from the Terraform output.

### 8. Start voice and seed

```bash
sh scripts/voice-up.sh
```

Fill `.env` with:

- `SEED_USER_PHONE` = the caller's phone
- `SEED_DAUGHTER_PHONE`
- `SEED_EMERGENCY_PHONE`
- `SEED_PIN` optional
- `DEFAULT_CITY` / `DEFAULT_AREA`
- table names and reminder ARNs from `terraform output`

```bash
npx tsx scripts/demo-ready.ts
```

`make demo-ready` runs the same script. It seeds the demo user, contacts, and reminder when AWS and tables are ready, then prints the section 12 phone checklist. If `make` is missing on Windows, use `npx tsx scripts/demo-ready.ts`.

### 9. Probe Sonic before the phone gate

```bash
npx tsx scripts/sonic-probe.ts path/to/clip.wav
```

Needs Bedrock access and `SONIC_VOICE_ID=kiara`. If Hindi on a real 8 kHz call is unusable, stop and switch to the Stage 3B fallback before the demo.

### 10. Maps compare

```bash
npx tsx scripts/maps-compare.ts
```

Keep Amazon Location when 8 of 10 fixture queries resolve.

## Amazon Connect build (branch `connect-migration`)

An inbound Hindi agent on Amazon Connect agentic voice, built alongside the Twilio stack in `infra/environments/connect`. Full apply order, cost drivers and unverified items are in [docs/CONNECT.md](docs/CONNECT.md).

Steps the Terraform provider cannot do:

- `scripts/connect/release-bot.sh`: builds the Lex locales, creates a bot version, creates or updates the alias `live` with the Lambda code hook, and associates it with the Connect instance (`aws lexv2-models build-bot-locale`, `create-bot-version`, `create-bot-alias`/`update-bot-alias`, `aws connect associate-bot`).
- `scripts/connect/unrelease-bot.sh`: reverses that before `terraform destroy` (`aws connect disassociate-bot`, `aws lexv2-models delete-bot-alias`, `delete-bot-version`).
- Console: set each Lex locale's speech model to Advanced, and set the inbound flow's Set voice block to agentic voice Katie.

## Demo script

Use your own verified phones. Do not call real shops.

1. Call the Twilio number from the seeded user phone. Expect a Hindi greeting and “press 9 to repeat”.
2. Ask for a nearby plumber. Confirm the shop with 1. After the summary, press 1 to bridge, or 2 for the next shop.
3. Say “meri beti ko phone lagao”. Press 1 to call, or 2 for the next match.
4. Press 0 for emergency. Confirm with 1. Enter the PIN if one is set.
5. Create a reminder, confirm with 1, then wait for the outbound call. Press 1 when done or 2 to snooze.
6. Ask for walking directions. Confirm destination and landmark with 1. Ask for the next step. Press 9 to repeat.
7. Open CloudWatch dashboard `klikn-demo-ops` during a call.
8. Record the demo video from a real keypad phone.

Local checks that do not need a phone:

```bash
npx tsx scripts/nav-sim.ts
npx tsx scripts/rate-limit-check.ts
npx tsx scripts/fire-reminder.ts +91XXXXXXXXXX seed-reminder
```

## After judging

```bash
sh scripts/voice-down.sh
terraform -chdir=infra/environments/demo destroy
terraform -chdir=infra/bootstrap destroy
```

Tag `v1-demo` only after the phone checklist passes.

## Limitations and roadmap

- Automated calls to real businesses are a compliance problem in India. The demo uses your own test phones.
- Twilio trial plays a trial message and only calls verified numbers.
- No call recording. Transcripts are not stored.
- Dashboard, Google Calendar, and People sync stayed on the cut line. Profile setup is `scripts/seed.ts`.
- Roadmap: India outbound-call compliance, more languages, transit directions.

## Stage notes

The sections below are the stage-by-stage run commands. Use Setup above for a first deploy.

### Stage 2 local echo

`enable_alb` defaults to false. For the ngrok fallback:

1. `npm run build`
2. Start ngrok on port 8080.
3. Set `PUBLIC_API_URL` to the ngrok HTTPS URL and `PUBLIC_VOICE_WSS_URL` to `wss://<host>/media`.
4. Set `ECHO_MODE=1` and run `node scripts/echo-local.mjs`.
5. Point the Twilio voice webhook at `$PUBLIC_API_URL/twilio/voice`.

### Stage 3 Sonic probe

With `ECHO_MODE=0`, the voice server opens one Sonic session per call, speaks the i18n greeting, resamples Twilio 8 kHz mu-law to 16 kHz PCM, and plays 24 kHz Sonic audio back as 20 ms mu-law frames. Barge-in sends Twilio `clear`. Press 9 to repeat. Sessions rotate before the 8-minute Bedrock limit.

### Stage 5 vendor call

A user call can propose a shop check. The server dials only after DTMF 1. After the summary, DTMF 1 bridges both legs for at most `DEMO_MAX_BRIDGE_SECONDS`.

### Stage 6 contacts and emergency

`find_contact` matches name, Devanagari alias, and relation words such as beti. `call_contact` dials only after DTMF 1. Press 0 for emergency.

### Stage 7 reminders

`create_reminder` writes the row and the one-time schedule only after DTMF 1. On the reminder call, press 1 when done or 2 to snooze 10 minutes.

### Stage 8 walking directions

Confirm destination and landmark with DTMF 1. Steps stay under 15 words. Off-route is `NAV_OFF_ROUTE_METERS` (default 150).

### Stage 10 limits

Daily vendor-check, reminder, and outbound-call limits use atomic counters on the users row. Three wrong PINs lock emergency calling for the rest of the day. Twilio webhooks require a valid signature.
