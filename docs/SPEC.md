# Klikn: Cursor Build Spec v2

Voice assistant for feature phones. Works over a normal phone call, in Hindi first. Every AWS resource is created by Terraform.

> **Platform change (branch `connect-migration`).** Amazon Connect replaced Twilio, Nova 2 Sonic and the Fargate voice server. Calls now run through Connect contact flows, a Lex V2 bot for speech-to-text and keypad input, and the `agent-turn` Lambda (Bedrock Converse with the same tools and the same DTMF confirmation rule). Reminders retry once and are then marked missed; there is no SMS. [docs/CONNECT.md](CONNECT.md) describes the current architecture, deployment and open questions. Sections 2 to 4, 8, 10 and stages 2, 3 and 5 below describe the Twilio build, kept for history under git tag `legacy-twilio`.

The product one-pager (`klik spec.pdf`, spec v1) describes the same four capabilities. This file wins wherever the two disagree: Nova 2 Sonic replaces the Transcribe + Bedrock + Polly loop, SSM Parameter Store replaces Secrets Manager, and Terraform creates every AWS resource.

| #   | Capability                     | One line                                                                                            |
| --- | ------------------------------ | --------------------------------------------------------------------------------------------------- |
| A   | Local service call-connect     | Find shop/service, call vendor, ask availability + price + delivery, confirm with user, bridge call |
| B   | Voice navigation without GPS   | Destination + landmark, walking route, one spoken step at a time, re-anchor by landmark             |
| C   | Reminders                      | Store reminder, outbound call at the time, one retry, then marked missed                            |
| D   | Contacts and emergency calling | "Call my daughter", emergency flow with confirmation                                                |

## 0. How to use this with Cursor

1. The repo root is this workspace. Section 5 lives in `.cursor/rules/klikn.mdc`. This file is `docs/SPEC.md`.
2. Feed one stage at a time. Do not move on until the stage's acceptance passes and the user approves it.
3. After each stage: git commit (only when asked), update the status table in section 14, run the acceptance on a real keypad phone where the stage says so.
4. Three people can work in parallel using the lanes in section 13.

## 1. Honest constraints

- Four capabilities in a hackathon ending 20 Dec only work as thin vertical slices. Build the shared voice loop once, then each capability at its smallest working version, then deepen.
- The riskiest pieces are not the features: (1) Twilio <-> server <-> Nova Sonic audio loop and sample-rate conversion, (2) Hindi quality on 8 kHz phone audio, (3) call bridging, (4) Twilio trial/India restrictions. Stages 2, 3 and 5 exist to kill these early.
- Stage 3 is a go/no-go gate. If Nova 2 Sonic Hindi is unusable over a real phone line, switch to the fallback pipeline (Stage 3B) before building anything else.
- Test on a real keypad phone from Stage 2 onward.
- Automated calls to real businesses are a compliance problem in India. Demo with your own test phones and say so in the pitch.
- Never cut: Stages 2, 3, 5 (A end to end) and the DTMF confirmation rule.

## 2. Technology decisions

| Concern         | Choice                                                                               | Notes                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Language        | TypeScript strict, Node 20, ESM                                                      | One language for the repo                                                                                   |
| IaC             | Terraform for every AWS resource                                                     | Section 6. No console clicks, no CDK, no CloudFormation                                                     |
| Telephony       | Twilio Voice + Media Streams (bidirectional)                                         | Exotel as backup                                                                                            |
| Realtime server | ECS Fargate + ALB (WSS) + ACM                                                        | Lambda cannot hold the stream. Local dev: ngrok                                                             |
| Voice AI        | Amazon Nova 2 Sonic (`amazon.nova-2-sonic-v1:0`) via Bedrock bidirectional streaming | Replaces Transcribe + LLM loop + Polly. Hindi supported. Regions: us-east-1, us-west-2, ap-northeast-1 only |
| Fallback voice  | Transcribe Streaming + Bedrock Converse + Polly (hi-IN)                              | Only built if Stage 3 gate fails. `VOICE_ENGINE=sonic\|pipeline`                                            |
| Translation     | None. Sonic says English place and route text in Hindi (system prompt)               | Amazon Translate was dropped: the org SCP denies it and Sonic handles Hindi natively                        |
| Maps            | Amazon Location (geo-places, geo-routes) behind `MapsProvider`; Google swappable     | Decide after the Stage 4 comparison                                                                         |
| State           | DynamoDB (provisioned 5/5, TTL)                                                      | Source of truth                                                                                             |
| Scheduling      | EventBridge Scheduler one-time schedules                                             | Group, role and permissions in Terraform; schedules created at runtime                                      |
| Workflows       | Step Functions Standard (reminder retry)                                             |                                                                                                             |
| Queues          | SQS (call events + DLQ)                                                              |                                                                                                             |
| API             | API Gateway HTTP API + Lambda                                                        |                                                                                                             |
| Auth            | Cognito (dashboard, optional)                                                        |                                                                                                             |
| Dashboard       | React + Vite on S3 + CloudFront (optional, cut line)                                 | Default is `scripts/seed.ts`                                                                                |
| Secrets         | SSM Parameter Store SecureString                                                     | Free; no Secrets Manager                                                                                    |
| SMS fallback    | Twilio SMS                                                                           | SNS SMS in India needs DLT                                                                                  |
| Observability   | CloudWatch logs/metrics/alarms (max 8 custom metrics, max 10 alarms)                 | 3-day log retention                                                                                         |
| Cost safety     | AWS Budgets alarm + per-user rate limits + `kill-switch.sh`                          |                                                                                                             |

## 3. Repo layout

```
.cursor/rules/klikn.mdc
docs/SPEC.md
docs/IAM.md
package.json                 (npm workspaces)
tsconfig.base.json
Makefile                     (deploy, destroy, demo-ready)
infra/
  bootstrap/                 (local-state TF: creates the state bucket)
  versions.tf
  environments/demo/         (backend.tf providers.tf main.tf variables.tf outputs.tf terraform.tfvars.example)
  modules/                   (network data parameters voice api auth web scheduler observability budget)
packages/
  shared/                    (types, zod schemas, logger, i18n, language config, repositories)
  maps/                      (MapsProvider + amazon-location + google adapters)
  agent/                     (system prompts, tool registry, SonicSession, state machines)
services/
  voice-server/              (Fastify + ws, runs on Fargate)
  api/                       (Lambdas: twilio-voice, twilio-status, dashboard API)
  reminder-worker/           (Lambda)
apps/dashboard/              (optional)
scripts/                     (see section 6.4)
test/fixtures/
```

## 4. Architecture

```mermaid
flowchart LR
  Phone[Feature phone] --> Twilio[Twilio Voice]
  Twilio -->|webhook| APIGW[API Gateway]
  APIGW --> TwimlL[twilio-voice Lambda]
  Twilio -->|Media Streams WSS| ALB[ALB + ACM]
  ALB --> VS[Voice server on Fargate]
  VS <--> Sonic[Bedrock: Nova 2 Sonic]
  VS --> Tools[Tool registry]
  Tools --> Maps[MapsProvider: Amazon Location]
  Tools --> DDB[(DynamoDB)]
  VS -->|REST calls.create/update| Twilio
  Twilio -->|status callback| APIGW
  APIGW --> StatusL[twilio-status Lambda] --> SQS[SQS call events]
  SQS --> VS
  EB[EventBridge Scheduler] --> RW[reminder-worker Lambda] --> SFN[Step Functions retry]
  SFN --> Twilio
  SSM[SSM Parameter Store] --> VS
  CW[CloudWatch] --- VS
```

## 5. Cursor rules

The rules file is `.cursor/rules/klikn.mdc`. Do not duplicate edits there without updating this section. The rules cover TypeScript strict ESM, Terraform-only infrastructure, SSM for secrets, phone masking, DTMF confirmation before side effects, i18n, cost guardrails, and per-stage tests.

## 6. Terraform spec

### 6.1 Rules

- Terraform >= 1.10. AWS provider pinned to the current major (6.x; `~> 6.75` as of 2026-12-03). One root: `infra/environments/demo`. Modules in `infra/modules/*`. No resources in the root except module calls.
- Every module has `main.tf`, `variables.tf`, `outputs.tf`, `README.md`.
- Provider `default_tags`: `project=klikn`, `env=demo`, `owner=<name>`.
- State bucket is created by `infra/bootstrap/` (local state: S3 bucket, versioning, SSE-S3, public access blocked). After apply, `environments/demo/backend.tf` uses that bucket with `use_lockfile = true` (no DynamoDB lock table).
- Secrets: Terraform creates `aws_ssm_parameter` SecureString placeholders with `lifecycle { ignore_changes = [value] }`. Real values are set with `scripts/set-secrets.sh` (`aws ssm put-parameter --overwrite`). This sets data, not infrastructure, and keeps secrets out of state.
- Region variables: `app_region` and `bedrock_region` (must be us-east-1, us-west-2 or ap-northeast-1 for Nova 2 Sonic). Default both to ap-northeast-1. Verify Amazon Location and other services exist in the chosen region. If they do not, use a second provider alias for Bedrock only.
- Model config as variables: `nova_sonic_model_id` (default `amazon.nova-2-sonic-v1:0`), `sonic_voice_id`, `voice_engine`. The voice module writes them to SSM String parameters and injects them as task env vars.
- Deploy is one command: `make deploy` runs `build-lambdas.sh`, then `terraform apply`. The image push is a `terraform_data` + `local-exec` running `push-image.sh`, triggered by `image_tag`.
- Tools: `terraform fmt -check`, `validate`, `tflint`. Optional: checkov.

### 6.2 Modules

**network:** VPC, 2 public subnets (2 AZ), IGW, route table. No NAT and no private subnets by default. `enable_nat_gateway = true` (a user-approved exception to the no-NAT cost rule) adds 2 private subnets, one Elastic IP and one NAT gateway, and moves the voice task into the private subnets with no public IP. SGs: ALB (443 from anywhere), task (8080 from ALB SG only), egress all.

**data:** 7 DynamoDB tables from section 7 via `for_each`, PROVISIONED 5/5 (GSIs included, total under 25 RCU/WCU), TTL where listed, AWS-owned encryption, PITR off. SQS call-events + DLQ (`maxReceiveCount` 3). S3 logs bucket (`force_destroy`, block public access, 7-day lifecycle).

**parameters:** SSM SecureString placeholders: `/klikn/twilio/account_sid`, `/klikn/twilio/auth_token`, `/klikn/google/client_id`, `/klikn/google/client_secret`, `/klikn/oauth/state_hmac`, `/klikn/maps/google_key`. SSM String parameters for non-secret config: table names, queue URL, public URLs, model id, voice id, regions. Exports an IAM policy document granting `ssm:GetParameter` on `/klikn/*`.

**voice:** ECR (`force_delete`, scan on push). ECS cluster, task definition (Fargate, 512 CPU / 1024 MB, awsvpc), service (`desired count = var.voice_desired_count`, public IP, health grace 60 s). ALB (HTTP 8080 target group, health `/healthz`, deregistration delay 30 s, no stickiness, idle timeout 3600), HTTPS listener with ACM cert (DNS validation if `route53_zone_id` given). Variables: `domain_name?`, `route53_zone_id?`, `voice_desired_count` (default 0), `image_tag`, `enable_alb` (false when using ngrok). Log group retention 3 days. Task role (least privilege): `bedrock:InvokeModelWithBidirectionalStream` scoped to the Nova 2 Sonic model ARN in `bedrock_region` (confirm the exact action name in the IAM docs), DynamoDB tables, SQS send, SSM read `/klikn/*`, `cloudwatch:PutMetricData`, Amazon Location actions actually used (verify prefixes in docs). Add `bedrock:Converse*`, `transcribe:StartStreamTranscription`, `polly:SynthesizeSpeech` only via a dynamic block when `voice_engine = "pipeline"` or the vendor text agent needs them. Execution role: ECR pull, logs, SSM injection.

**api:** HTTP API, `$default` stage (throttle 20 rps, burst 40). Routes: `POST /twilio/voice`, `POST /twilio/status`, authenticated dashboard routes (JWT authorizer from auth), `GET /google/callback`. Lambdas (nodejs20.x, 256 MB, 10 s, zip from `build-lambdas.sh` + `source_code_hash`), env holds SSM parameter names not values. Log groups 3 days.

**auth (optional):** Cognito user pool + SPA client. Outputs pool id, client id, issuer.

**web (optional):** S3 + CloudFront with OAC, SPA fallback (403/404 to `/index.html`).

**scheduler:** `aws_scheduler_schedule_group` `klikn-reminders`, invoke role for the reminder-worker Lambda, reminder-worker Lambda, Step Functions Standard state machine from `state_machine.asl.json.tftpl` (PlaceCall, WaitForResult via task token with 60 s timeout, Choice, Wait 300 s, retry max 1-2, SendSms, MarkFailed/MarkDone). Permissions `scheduler:CreateSchedule`, `scheduler:DeleteSchedule` and `iam:PassRole` (for the invoke role) are granted to the voice task role and API Lambda role.

**observability:** CloudWatch dashboard (`templatefile` JSON), up to 10 alarms (ALB 5xx, DLQ depth > 0, running task count 0, turn latency p95, Bedrock error spike), SNS topic + email.

**budget:** `aws_budgets_budget` monthly 10 USD, alerts at 50/80/100 percent.

### 6.3 What is not Terraform, and why

| Item                                   | How                                                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Bedrock model access                   | Check in the Bedrock console if the region still needs enabling. If so, it is the one manual AWS step. Put it in the README prerequisites |
| Real secret values                     | `scripts/set-secrets.sh` (data only)                                                                                                      |
| Twilio and Google console setup        | Manual, outside AWS (section 10)                                                                                                          |
| Amazon Location                        | Verify provider coverage. The newer geo-places/geo-routes APIs may need only IAM and no resource. Decide from provider docs, not memory   |
| Reminder schedules, nav and call state | Runtime data created by app code inside Terraform-owned groups, roles and tables                                                          |

### 6.4 Scripts

`build-lambdas.sh`, `push-image.sh`, `set-secrets.sh`, `voice-up.sh`, `voice-down.sh` (set `voice_desired_count` via `terraform apply -var`), `kill-switch.sh`, `seed.ts`, `place-call.ts`, `text-chat.ts`, `maps-compare.ts`, `sonic-probe.ts`, `fire-reminder.ts`, `nav-sim.ts`, `rate-limit-check.ts`, `demo-ready.ts`. Stage 9 `seed.ts` also writes a reminder.

### 6.5 Free-tier notes

- Accounts created after 15 Jul 2025 get sign-up credits. The Free plan may block Bedrock, ECS or ELB. If so, upgrade to Paid (credits still apply). Check Billing > Credits.
- Run Fargate and ALB only during testing and demo. Destroy voice after judging: `terraform destroy -target=module.voice`.
- Not free (budget for it): ALB + Fargate hours, Nova 2 Sonic audio tokens, Location (cents), Twilio minutes (not AWS). Check the pricing pages before relying on estimates.
- Twilio trial: plays a trial message, requires the callee to press a key, calls only verified numbers. Use your own verified phones, or top up slightly, or use Exotel. Each bridged minute costs two legs: cap bridges with `DEMO_MAX_BRIDGE_SECONDS=120`, vendor Q&A with `VENDOR_QA_MAX_SECONDS=60`, reminder retries max 1.

## 7. Data model

DynamoDB, provisioned 5/5, TTL where noted.

| Table         | PK      | SK         | Attributes                                                                                  |
| ------------- | ------- | ---------- | ------------------------------------------------------------------------------------------- |
| users         | phone   | none       | name, language, city, area, homeLat, homeLng, pinHash, googleLinked, createdAt, status      |
| contacts      | phone   | contactId  | name, aliases[] (Devanagari), relation, number, isEmergency, source                         |
| reminders     | phone   | reminderId | text, fireAtUtc, tz, status, attempts, scheduleName, calendarEventId?                       |
| call_sessions | callSid | none       | phone, direction, language, fsmState, pendingAction, ttl                                    |
| nav_sessions  | phone   | none       | destination, lastPoint, steps[], stepIndex, ttl                                             |
| vendor_checks | checkId | none       | phone, query, candidates[], chosenPlaceId, userCallSid, vendorCallSid, answers, status, ttl |
| call_log      | callSid | none       | phone, type, startedAt, endedAt, outcome, durationSec                                       |

GSIs: reminders by status + fireAtUtc, vendor_checks by vendorCallSid. Cache maps results in DynamoDB with 24 h TTL (add a small cache table, still inside the 25 RCU/WCU budget).

## 8. Voice runtime and tools

### 8.1 SonicSession (`packages/agent`)

One Nova 2 Sonic bidirectional stream per call leg. The wrapper owns the event protocol and exposes:

- `sendAudio(pcm)`; emits `audioOut(pcm)`, `userTranscript(text)`, `assistantTranscript(text)`, `toolUse(name, args, id)`, `interrupted`.
- `sendToolResult(id, json)` and `sendText(role, text)` for server-injected messages (for example "user pressed 1").
- Session start config: system prompt (Hindi, gender stated), tool schemas, voice id from env.
- Audio path: Twilio mulaw 8 kHz -> PCM16 8 kHz -> resample to Sonic input rate -> Sonic. Sonic output rate -> resample to 8 kHz -> mulaw -> 160-byte frames paced at 20 ms.
- Barge-in: on `interrupted`, send Twilio clear and drop the outbound audio queue.
- Verify against the Nova Sonic user guide before coding: client package and command name for bidirectional streaming (HTTP/2 handler), input/output sample rates, event names, how tool results and text inputs are sent, session time limits and how to rotate a long session.

### 8.2 Dialogue FSM

`GREETING -> LISTENING -> THINKING -> SPEAKING -> AWAIT_DTMF -> LISTENING`, side states `VENDOR_HOLD`, `NAVIGATING`. DTMF is handled by the server before the model sees anything. 0 = emergency, 9 = repeat.

### 8.3 Tools

Zod schemas in `packages/agent`. Tools with side effects return a `PendingAction` and do nothing until DTMF 1.

| Tool                                  | Args                         | Returns                                                 | Side effect                       |
| ------------------------------------- | ---------------------------- | ------------------------------------------------------- | --------------------------------- |
| find_places                           | query, nearLandmark?         | up to 3 {placeId,name,distanceM,rating,openNow,address} | none                              |
| get_place                             | placeId                      | details + phone                                         | none                              |
| propose_vendor_check                  | placeId, items?, questions[] | PendingAction                                           | none until DTMF 1                 |
| bridge_to_vendor                      | checkId                      | PendingAction                                           | bridges after DTMF 1              |
| set_destination / confirm_destination | text / candidateId           | up to 3 candidates / ok                                 | updates nav session               |
| set_location / confirm_location       | landmarkText / candidateId   | candidates / first or next step                         | updates nav session               |
| next_step / repeat_step               | none                         | step text                                               | none                              |
| nearest_facility                      | type                         | ranked list (route matrix)                              | none                              |
| create_reminder                       | text, whenLocalIso           | PendingAction (read-back)                               | creates after DTMF 1              |
| list_reminders / cancel_reminder      | reminderId?                  | list / ok                                               | cancel after DTMF 1               |
| find_contact                          | nameOrRelation               | up to 3 matches                                         | none                              |
| call_contact                          | contactId                    | PendingAction                                           | dials after DTMF 1                |
| emergency                             | none                         | PendingAction (primary contact + option 112)            | dials after DTMF 1 (+ PIN if set) |
| end_call                              | none                         | ok                                                      | hangs up                          |

## 9. Stages

### Stage 0: Scaffold and bootstrap (about 1 h)

Goal: monorepo compiles, state bucket exists via Terraform, `terraform validate` passes.

Create the npm-workspaces monorepo from section 3: TypeScript strict, ESM, vitest, eslint, prettier. Add `packages/shared` with logger (pino, phone masking), zod env loader, E.164 helpers, language config type. Create `infra/bootstrap` (local-state Terraform creating the versioned, SSE-S3, public-blocked state bucket), `infra/versions.tf`, `infra/environments/demo` (`backend.tf` with `use_lockfile`, `providers.tf` with `default_tags` and `app_region`/`bedrock_region` variables) and empty modules per section 6.2 with variables/outputs/README. Add a Makefile with build, test, lint, tf-fmt, tf-validate, plan, deploy, destroy.

Acceptance: `npm run build && npm test` pass. `terraform -chdir=infra/bootstrap apply`, then `terraform -chdir=infra/environments/demo init && validate` pass.

### Stage 1: Network, data, parameters, budget (about 2 h)

Implement Terraform modules network, data, parameters and budget per sections 6 and 7. Constraints: no NAT, no CMK, provisioned 5/5 DynamoDB (total under 25), SSM SecureString placeholders with `ignore_changes` on value, S3 `force_destroy`, 3-day log retention. Export table names/ARNs and write non-secret config to SSM String parameters under `/klikn/*`. Write scripts `set-secrets.sh`, `voice-up.sh`, `voice-down.sh`, `kill-switch.sh`. Run fmt, validate, tflint. Create empty skeletons for the other modules.

Acceptance: `terraform apply` succeeds, tables and parameters visible, secrets set with `set-secrets.sh`, budget alarm exists.

### Stage 2: Telephony echo (about 3 h) RISK

Goal: call the Twilio number from a keypad phone, speak, hear your own speech echoed back by the server.

Implement `services/voice-server` (Fastify + ws) handling Twilio Media Streams (start, media, dtmf, mark, stop), G.711 mulaw <-> PCM16 codec and a resampler in `packages/agent/audio.ts` (unit tests with known vectors), 20 ms frame pacing, `ECHO_MODE=1`, and `/healthz`. Add `services/api` Lambda `twilio-voice` returning `<Response><Connect><Stream url="wss://.../media"><Parameter name="from" value="{{From}}"/></Stream></Connect></Response>` with `twilio.validateRequest`. Implement Terraform modules voice and api (section 6.2), Dockerfile (multi-stage `node:20-slim`), `push-image.sh` wired through `terraform_data`.

Acceptance: codec and resampler tests pass. Real call: echo within about 1 s, no dropouts for 60 s, no Twilio 11200/31920 errors.

Fallback: `enable_alb=false`, run locally behind ngrok, point Twilio at it.

### Stage 3: Nova 2 Sonic Hindi loop (about 3 h) RISK, GO/NO-GO GATE

Goal: talk to the agent in Hindi over a real phone line with barge-in.

Implement Stage 3 in `packages/agent` and `services/voice-server` per section 8: SonicSession wrapper, system prompt builders (Hindi with stated gender, en-IN), tool registry with a stub `end_call`, CallSession class implementing the FSM with barge-in (Sonic `interrupted` -> Twilio `clear`), i18n strings (greeting, goodbye, repeat prompt), EMF metric `TurnLatencyMs` (speech end to first audio). Add `scripts/sonic-probe.ts` that streams a WAV file to Sonic and prints transcript and output audio length (works without Twilio). Add IAM for Bedrock bidirectional streaming in the voice module and model/voice variables via SSM. Verify the Bedrock streaming API details in the Nova Sonic user guide before coding.

Acceptance (gate): on a real keypad phone, say five varied Hindi sentences (include a shop name and a landmark). Agent answers in Hindi, typical response under 2.5 s, barge-in stops the agent within about 300 ms, transcript accuracy acceptable to a native speaker. If this fails, do Stage 3B.

### Stage 3B: Fallback pipeline (only if the gate fails, about 3 h)

Transcribe Streaming (hi-IN) + Bedrock Converse + Polly (hi-IN, pcm 8000). Same SonicSession interface, implemented as `PipelineSession`, selected by `VOICE_ENGINE=pipeline`. Add the transcribe/polly/converse IAM via the dynamic block. Filler string if LLM latency > 1.2 s.

### Stage 4: Maps and place search (about 2 h)

Implement `packages/maps`: `MapsProvider { searchPlaces, getPlace, geocode, route, routeMatrix }`, an Amazon Location adapter (geo-places, geo-routes; verify package and command names in the AWS SDK docs), a Google adapter, a distance/rating/openNow ranker, DynamoDB cache (24 h TTL). Place text stays in the provider's language and the Hindi system prompt tells Sonic to say it in Hindi (no Amazon Translate). Add tools `find_places` and `get_place` with city/area bias from the user profile. Add `scripts/maps-compare.ts` and `test/fixtures/queries.json` (10 queries around the demo area). Add Location IAM to the voice task role after checking provider docs for actions.

Acceptance: compare script run. Pick Amazon Location if 8 of 10 resolve correctly, else Google. By phone: "mujhe plumber chahiye" returns 3 options spoken in Hindi.

### Stage 5: Capability A, vendor pre-check and bridge (about 4 h) RISK

Call topology: `<Connect><Stream>` calls cannot be moved into a conference while streaming.

1. User call stays on its stream (agent says "please wait", hold prompt every about 10 s).
2. Server creates the vendor call via Twilio REST with its own bidirectional stream (`/media?role=vendor&checkId=...`). A second SonicSession runs the vendor sub-agent.
3. On user DTMF 1: both legs are updated via REST with `<Dial><Conference>` room `check-<checkId>`. Both media streams end, the voice server drops both sockets, no AI audio or transcription runs on the bridged call. After handover the server only logs call end via status callback.
4. Optional: tell vendor "connecting you to the customer now", user "connecting you now, goodbye". Equivalent alternative: `<Enqueue>` / `<Dial><Queue>`.
5. Vendor dropped while waiting: redial once into the conference, then redirect the user into the same room.

Vendor sub-agent: separate system prompt (Hindi), discloses it is an automated assistant, states the need, asks availability, price, delivery (+ ETA). Max 3 questions, 60 s cap, 25 s no-answer hangup. Output via `record_answers` tool: `{available: yes|no|unclear, price: string|null, delivery: yes|no|unclear, eta: string|null, notes: string, confidence: 0..1}`.

FSM (persist in `vendor_checks`): `PROPOSED -> CONFIRMED -> DIALING -> QA -> HOLDING -> SUMMARISED -> BRIDGING -> DONE | FAILED | DECLINED`. Twilio status callback -> twilio-status Lambda -> SQS -> voice-server consumer. Dev safety: `VENDOR_NUMBER_OVERRIDE` forces all vendor calls to a test number.

Implement VendorCheckManager with the FSM and DynamoDB persistence, Twilio REST helpers (create call with Connect/Stream TwiML, update calls with Conference TwiML, `DEMO_MAX_BRIDGE_SECONDS` timeLimit), status route + SQS consumer, tool `propose_vendor_check` returning PendingAction with server-side DTMF confirmation, vendor sub-agent prompt and `record_answers` tool, a Hindi summary generator ("dukaan ne bataya..." wording from i18n). Handle: no answer, voicemail/IVR (Twilio AMD or silence + low confidence), vendor says no (offer next candidate), vendor dropped (redial once), user declines (hang up vendor politely), user hangs up mid-check (terminate vendor call). Add `scripts/place-call.ts` for the vendor leg alone. Add SQS and status-route permissions in Terraform.

Acceptance (two test phones): happy path: user picks 1, vendor phone rings, you answer in role, user hears summary, presses 1, both talk. Unhappy: no answer, "no stock", user presses 2 for next candidate, user hangs up mid-check. `vendor_checks` row shows correct states.

### Stage 6: Capability D, contacts and emergency (about 2 h)

Implement tools `find_contact`, `call_contact`, `emergency`. Fuzzy match (fuse.js) over name, aliases (Devanagari), relation words (beti, beta, doctor...) with a small relation-normalisation map per language. `call_contact` returns a PendingAction; on DTMF 1 update the user's call via REST to `<Dial>` the number with an action URL that returns to `/twilio/voice` on no answer. Global DTMF 0 emergency shortcut handled in CallSession before the model: confirm with DTMF 1 (PIN only if configured), call the primary emergency contact, offer 112 (speak the number if the carrier does not support dialing it). No maps, no extra model turns on this path. Best-effort Twilio SMS to the emergency contact. Seed contacts via `scripts/seed.ts`. Unit tests for Hindi and English matching.

Acceptance: "meri beti ko phone lagao" -> confirm -> daughter's test phone rings and connects. Press 0 -> emergency flow completes in under 10 s of interaction. Wrong match corrected by pressing 2.

### Stage 7: Capability C, reminders (about 2-3 h)

Flow: `create_reminder` -> read-back -> DTMF 1 -> write reminders row + create EventBridge one-time schedule (`at(...)`, profile timezone, `ActionAfterCompletion=DELETE`, group `klikn-reminders`) targeting reminder-worker with `{phone, reminderId}`. The worker starts a Step Functions execution: PlaceCall -> WaitForResult (task token, 60 s) -> confirmed: MarkDone; else Wait 300 s -> retry (max 1-2) -> SMS fallback -> MarkFailed. Outbound call TwiML is `<Connect><Stream>` with `reminderId` parameter. The voice server speaks the reminder text: 1 = done, 2 = snooze 10 min (new schedule).

Implement the Terraform scheduler module (schedule group, invoke role, reminder-worker Lambda, Step Functions state machine from a templatefile ASL, task-token callback from the status webhook) and the IAM grants for runtime schedule creation. Implement tools `create_reminder`, `list_reminders`, `cancel_reminder`. The model returns an ISO local time; the server verifies it is in the future and within 1 year. Implement outbound reminder call handling in voice-server and `scripts/fire-reminder.ts`.

Acceptance: "3 minute mein yaad dilao" by voice -> call arrives -> press 2 snoozes -> ignore it -> retry then SMS. `reminders.status` transitions correctly.

### Stage 8: Capability B, voice navigation (about 3 h)

Nav FSM: `ASK_DEST -> CONFIRM_DEST -> ASK_LANDMARK -> CONFIRM_LANDMARK -> GUIDING -> ARRIVED`. Pedestrian route, steps condensed to under 15 words, distances rounded, said in Hindi by Sonic. Any utterance with a landmark triggers `set_location` (re-anchor). "pahunch gaya" advances the step. If the new location is more than 150 m from the polyline, recompute. `nearest_facility` speaks the closest two with minutes.

Implement nav FSM in `packages/agent`, tools `set_destination`, `confirm_destination`, `set_location`, `confirm_location`, `next_step`, `repeat_step`, `nearest_facility` using MapsProvider. Persist `nav_sessions` with TTL 6 h. Write a pure, unit-tested step condenser and a polyline distance helper (150 m configurable). Add `scripts/nav-sim.ts` feeding landmark strings and printing spoken steps.

Acceptance: 3-landmark walk on a phone with one ambiguous landmark and one wrong-match correction. nav-sim passes the same scenario.

### Stage 9: Profile setup (default: seed script; dashboard is a cut line)

Default: `scripts/seed.ts` creates the demo user (language hi, city, area, PIN), contacts (one emergency), and a reminder. Optional dashboard: Terraform modules auth, web and dashboard routes in api; five minimal pages (login, profile, contacts, reminders, delete account). Skip Google OAuth and phone verification unless time remains.

### Stage 10: Observability, security, cost (about 1-2 h)

Implement the observability module (dashboard: active calls, TurnLatencyMs p50/p95, vendor-check outcomes, reminder success, Fargate CPU/mem; up to 10 alarms: ALB 5xx, DLQ depth, running tasks 0, latency, Bedrock errors; SNS email). Add Twilio signature validation on all webhooks, a DynamoDB atomic-counter rate limiter (vendor checks per day, reminders, outbound calls), PIN lockout after 3 failures, and `docs/IAM.md` listing every role's policies. No call recording; transcripts not stored (or TTL 24 h).

Acceptance: dashboard shows live data during a call. Forced failure triggers an alarm. The 6th vendor check in a day is blocked.

### Stage 11: Integration and demo (about 2 h)

Run the checklist in section 12 on a real keypad phone. `make demo-ready` seeds data and prints checks. Pre-warm: `voice_desired_count=1`, confirm Bedrock model access, top up Twilio, verify test numbers. Record the demo video. README: overview, architecture (Mermaid), AWS services table, setup, demo script, limitations and roadmap (India outbound-call compliance, more languages, transit directions). Tag `v1-demo`, freeze, and `terraform destroy` after judging.

## 10. Twilio configuration checklist

- Buy or verify a number with voice support in your region. On a trial account verify every test phone.
- Incoming voice webhook: `POST https://<api>/twilio/voice`. Outbound status callback: `POST https://<api>/twilio/status`.
- Enable India in Voice Geo Permissions.
- Store account SID and auth token via `set-secrets.sh`.
- Keep an Exotel account ready as a backup.

## 11. Environment variables

Voice-server, all injected by Terraform: `APP_REGION`, `BEDROCK_REGION`, `NOVA_SONIC_MODEL_ID`, `SONIC_VOICE_ID`, `VOICE_ENGINE`, `MAPS_PROVIDER`, `TABLE_*`, `CALL_EVENTS_QUEUE_URL`, `PUBLIC_VOICE_WSS_URL`, `PUBLIC_API_URL`, `SSM_PREFIX=/klikn`, `DEFAULT_LANGUAGE=hi`, `DEMO_MAX_BRIDGE_SECONDS`, `VENDOR_QA_MAX_SECONDS`, `VENDOR_NUMBER_OVERRIDE` (dev), `ECHO_MODE` (dev).

## 12. Real-phone test checklist

- Inbound call greeted in Hindi
- Barge-in works
- A: shortlist, vendor leg, summary, bridge, decline, next candidate, vendor no-answer
- D: call contact, wrong-match correction, emergency via keyword and via 0
- C: create by voice, call received, snooze, retry, SMS fallback, cancel
- B: destination confirm, landmark confirm, 3 re-anchors, wrong-match correction, repeat, arrival
- Alarms and dashboard show data
- 10-minute soak call without drops (include a Sonic session rotation if the model has a session time limit)
- `terraform destroy` leaves nothing behind

## 13. Build order, lanes and cut lines

Critical path: S0 -> S1 -> S2 -> S3 (gate) -> lanes fan out -> S10 -> S11.

| Lane               | Focus                                             | Stages                     |
| ------------------ | ------------------------------------------------- | -------------------------- |
| 1. Voice/telephony | audio loop, Sonic session, vendor call and bridge | S2, S3, S5, S6 (call part) |
| 2. Platform        | Terraform, data, observability, dashboard if any  | S0, S1, S9, S10            |
| 3. Tools/features  | maps, nav, reminders, contacts logic              | S4, S6 (matching), S7, S8  |

Cut in this order if behind:

1. Dashboard, Google Calendar/People sync (seed script only)
2. Step Functions retry (single retry in Lambda)
3. nearest_facility and transit
4. Capability B beyond a 1-landmark demo
5. Observability polish (keep budget alarm and DLQ alarm)

Never cut: Stages 2, 3, 5 and the DTMF confirmation rules.

## 14. Status table

Update after every stage. Do not start the next stage until the user approves the current one.

| Stage                         | Status      | Real-phone tested | Notes                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ----------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 Scaffold + bootstrap        | in progress | n/a               | Local checks passed. State bucket apply is blocked until AWS credentials work.                                                                                                                                                                                                                                                                                                                                                    |
| 1 Network/data/params/budget  | in progress | n/a               | Seven tables, no cache table. Every table and GSI is 5/5 (45/45). Apply is blocked until AWS credentials work.                                                                                                                                                                                                                                                                                                                    |
| 2 Telephony echo              | in progress | no                | Codec, echo server, Twilio Lambdas, voice/api Terraform, and Dockerfile are written. Apply, a Twilio number, and a real-phone call are still blocked.                                                                                                                                                                                                                                                                             |
| 3 Sonic Hindi (gate)          | in progress | no                | SonicSession, Hindi prompt, barge-in, probe script, and Bedrock IAM are written. `sonic-probe.ts` gets Hindi speech back from Nova 2 Sonic in us-east-1. The real-phone gate still needs a Twilio number.                                                                                                                                                                                                                         |
| 4 Maps                        | in progress | no                | MapsProvider, Amazon/Google adapters, ranker, 24 h memory cache, find_places/get_place, and maps-compare are written. The DynamoDB cache table stays out per the Stage 1 decision. Amazon Translate is removed; Sonic says place text in Hindi. Compare script and phone search are not run yet.                                                                                                                                  |
| 5 A vendor check + bridge     | in progress | no                | Vendor FSM, DTMF confirm, vendor Sonic leg, SQS status consumer, and place-call script are written. Two-phone acceptance still needs Twilio numbers, AWS apply, and a public WSS URL.                                                                                                                                                                                                                                             |
| 6 D contacts + emergency      | in progress | no                | Contact match, DTMF confirm, DTMF 0 emergency, Dial TwiML, SMS, and seed script are written. Phone acceptance still needs Twilio numbers, AWS apply, and seeded test contacts.                                                                                                                                                                                                                                                    |
| 7 C reminders                 | in progress | no                | Reminder tools, DTMF confirm, one-time schedules, retry state machine, SMS fallback, and fire-reminder are written. Phone acceptance still needs Twilio numbers, AWS apply, and a public WSS URL.                                                                                                                                                                                                                                 |
| 8 B navigation                | in progress | no                | Nav FSM, step condenser, polyline off-route check, nav tools, nav_sessions persistence, and nav-sim are written. Route steps stay in English and Sonic says them in Hindi. Phone walk acceptance still needs a real call.                                                                                                                                                                                                         |
| 9 Profile setup               | in progress | n/a               | Seed script writes the demo user, contacts, and a reminder. The optional dashboard stays on the cut line. Apply still needs working AWS credentials.                                                                                                                                                                                                                                                                              |
| 10 Observability/security     | in progress | n/a               | Dashboard, alarms, DynamoDB daily counters, PIN lockout, Twilio signature checks, and IAM.md are written. Live dashboard and alarm acceptance still need AWS apply.                                                                                                                                                                                                                                                               |
| 11 Demo                       | done        | no                | demo-ready seeds data and prints the phone checklist. README has setup, architecture, and the demo script. Real-phone acceptance still needs AWS credentials, a Twilio number, and a public WSS URL.                                                                                                                                                                                                                              |
| C1 Connect infra              | in progress | no                | Branch `connect-migration`. Connect instance, US DID, queue, Lex hi_IN/en_IN bot, Lambdas, IAM, SSM and budget in `infra/environments/connect`; release-bot.sh for steps the provider lacks. Apply 1 blocked: the target account is AISPL, which cannot create Connect instances. See docs/CONNECT.md.                                                                                                                            |
| C2 Twilio replaced by Connect | in progress | no                | All four capabilities on Connect: agent-turn (Lex code hook, Bedrock Converse, existing tools, DTMF state machine in DynamoDB), vendor and reminder outbound flows, transfers with a Step Functions call cap, reminder retry without SMS, kill switch, alarms. Twilio, Sonic, Fargate, VPC and the demo environment deleted. Build, vitest, lint, terraform fmt/validate and tflint pass. Not applied: needs an AWS Inc. account. |
| D1 Landing + dashboard        | in progress | n/a               | `apps/dashboard` (React + Vite): landing page, three-step user setup, and a dashboard. The user is saved in the browser only (PIN as a SHA-256 hash). Analytics are seeded sample data until the call log API exists. Run with `npm run dashboard`. Not deployed.                                                                                                                                                                 |

## 15. Risks

| Risk                                                                                   | Mitigation                                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Sonic Hindi weak on 8 kHz phone audio                                                  | Stage 3 gate on a real phone, fallback pipeline (3B)                       |
| Sonic API details differ from assumptions (rates, events, tool results, session limit) | Read the Nova Sonic user guide before Stage 3, probe with `sonic-probe.ts` |
| Sonic only in us-east-1, us-west-2, ap-northeast-1                                     | Region variables, default Tokyo, measure latency early                     |
| Twilio trial/India restrictions                                                        | Verified numbers, geo permissions, Exotel backup                           |
| ALB/domain/cert delays                                                                 | ngrok for dev, `enable_alb` variable                                       |
| Call bridging complexity                                                               | Conference approach tested with two phones first                           |
| Vendor answers unpredictably                                                           | Structured output + confidence + "connect anyway" path                     |
| Landmark ambiguity                                                                     | Always confirm, top 3 candidates, DTMF                                     |
| Terraform time sink                                                                    | Few modules early, optional modules last, `terraform_data` for image push  |
| Cost                                                                                   | Budget alarm, rate limits, desired_count 0 outside demos, kill-switch      |
