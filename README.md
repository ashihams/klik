# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, and no app.

Build spec: [docs/SPEC.md](docs/SPEC.md). Product notes from the earlier one-pager are in `klik spec.pdf`. Where they disagree, `docs/SPEC.md` wins.

Stages 0 through 10 are written. None of them have been applied. AWS credentials on this machine were rejected, so the state bucket, VPC, tables, parameters, budget, voice service, and API do not exist yet. The Twilio account has no incoming phone number, so the real-phone tests cannot run yet.

After credentials work:

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
```

Copy the `state_bucket_name` output into `infra/environments/demo/backend.tf`, then `terraform -chdir=infra/environments/demo init`.

Copy `infra/environments/demo/terraform.tfvars.example` to `terraform.tfvars` in that same directory and set `budget_alert_email` before `terraform apply`.

Twilio credentials live in a local `.env` file, which git ignores. Copy `.env.example` if you need to recreate it. After the SSM parameters exist, `scripts/set-secrets.sh` reads `.env` and writes the Twilio account SID and auth token to Parameter Store. The script does not print secret values. Google values stay optional.

## Stage 2 local echo

`enable_alb` defaults to false. For the ngrok fallback:

1. `npm run build`
2. Start ngrok on port 8080.
3. Set `PUBLIC_API_URL` to the ngrok HTTPS URL and `PUBLIC_VOICE_WSS_URL` to `wss://<host>/media`.
4. Set `ECHO_MODE=1` and run `node scripts/echo-local.mjs`.
5. Point the Twilio voice webhook at `$PUBLIC_API_URL/twilio/voice`.

## Stage 3 Sonic probe

`scripts/sonic-probe.ts` streams a 16-bit mono WAV to Nova 2 Sonic and prints transcripts plus output audio length. It needs working AWS credentials, Bedrock model access, and `SONIC_VOICE_ID` (default demo voice `kiara`).

```bash
npx tsx scripts/sonic-probe.ts path/to/clip.wav
```

With `ECHO_MODE=0`, the voice server opens one Sonic session per call, speaks the i18n greeting, resamples Twilio 8 kHz mu-law to 16 kHz PCM, and plays 24 kHz Sonic audio back as 20 ms mu-law frames. Barge-in sends Twilio `clear`. Press 9 to repeat. Sessions rotate before the 8-minute Bedrock limit.

## Stage 4 maps compare

Set `DEFAULT_CITY` and `DEFAULT_AREA`, then:

```bash
npx tsx scripts/maps-compare.ts
```

The script runs 10 fixture queries against Amazon Location and, if `MAPS_GOOGLE_KEY` is set, Google. Pick Amazon Location when 8 of 10 queries resolve. Place search uses the caller profile city and area when a users row exists, otherwise the default city and area. Results are cached in process memory for 24 hours. The Stage 1 decision left out the DynamoDB cache table.

## Stage 5 vendor call

Set `TWILIO_FROM_NUMBER` to the Twilio number in E.164. For a safe demo, set `VENDOR_NUMBER_OVERRIDE` to your test phone. After the voice server is reachable:

```bash
npx tsx scripts/place-call.ts +91XXXXXXXXXX
```

A user call can propose a shop check. The server dials only after DTMF 1. The vendor leg uses a second Sonic session. After the summary, DTMF 1 bridges both legs into conference `check-<checkId>` for at most `DEMO_MAX_BRIDGE_SECONDS`. Point the Twilio status callback at `/twilio/status`.

## Stage 6 contacts and emergency

Set `TABLE_USERS`, `TABLE_CONTACTS`, `TABLE_REMINDERS`, `SEED_USER_PHONE`, `SEED_DAUGHTER_PHONE`, and `SEED_EMERGENCY_PHONE`. Optional `SEED_PIN` is stored only as `pinHash`.

```bash
npx tsx scripts/seed.ts
```

`find_contact` matches name, Devanagari alias, and relation words such as beti. `call_contact` dials only after DTMF 1. Press 2 for the next match. Press 0 for the emergency shortcut: confirm with 1, enter the PIN if one is set, call the emergency contact, send a best-effort SMS, and hear 112.

## Stage 7 reminders

`create_reminder` reads the text and time back. The row and the EventBridge one-time schedule are written only after DTMF 1. The schedule group is `klikn-reminders`. At fire time the reminder worker starts the retry state machine: call, wait 60 seconds, one retry after 300 seconds, then SMS. On the reminder call, press 1 when done or 2 to snooze 10 minutes.

```bash
npx tsx scripts/fire-reminder.ts +91XXXXXXXXXX <reminderId>
```

The script needs `REMINDER_STATE_MACHINE_ARN` from the demo Terraform output.

## Stage 8 walking directions

`set_destination` looks up a place. Confirm with DTMF 1, or press 2 for the next match. Then `set_location` re-anchors from a landmark. Steps stay under 15 words. If the new landmark is more than `NAV_OFF_ROUTE_METERS` (default 150) from the route line, the walking route is recomputed. `next_step` advances after the caller says they reached the step.

```bash
npx tsx scripts/nav-sim.ts
```

The sim walks three landmarks, including one ambiguous landmark and one wrong-match correction.

## Stage 9 profile seed

`scripts/seed.ts` writes the demo user (language, city, area, PIN hash), daughter and emergency contacts, and one reminder for the next day. If the reminder schedule environment variables are set, it also creates the one-time EventBridge schedule. The dashboard stays optional and is not part of this stage.

## Stage 10 observability and limits

CloudWatch dashboard `klikn-demo-ops` shows active calls, turn latency, vendor-check outcomes, reminder success, and Fargate CPU and memory. Alarms email the budget address. Daily vendor-check, reminder, and outbound-call limits use atomic counters on the users row. Three wrong PINs lock emergency calling for the rest of the day. Twilio webhooks still require a valid signature. Role policies are listed in [docs/IAM.md](docs/IAM.md). Calls are not recorded and transcripts are not stored.

```bash
npx tsx scripts/rate-limit-check.ts
```

The script allows five vendor checks and blocks the sixth.

`make deploy` runs `node scripts/build-lambdas.mjs`, then `terraform apply`. The voice image push is a `terraform_data` local-exec of `scripts/push-image.sh`, triggered by `image_tag`.
