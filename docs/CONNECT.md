# Klikn on Amazon Connect

Status: **Code complete for all four capabilities on Connect, not deployed.** Blocked on an AWS account that may create Connect instances (see below). Branch `connect-migration`.

Amazon Connect is now the only phone platform. The Twilio media-stream stack (voice server on Fargate, API Gateway webhooks, Nova Sonic, VPC and the `demo` environment) has been deleted from the branch; the last Twilio version is git tag `legacy-twilio`.

## How a call works

```text
caller -> US DID -> inbound flow
  set language hi-IN, voice Kiara -> profile-lookup Lambda -> Lex bot (greeting)
     every turn: Lex speech-to-text or keypad -> agent-turn Lambda (Lex code hook)
        TurnEngine (packages/agent/src/turn.ts): Bedrock Converse + the existing tools,
        DTMF state machine, state in DynamoDB call_sessions keyed by contactId
     Lambda answers ElicitSlot (keep talking) or Close with session attribute action:
        transfer -> Transfer to phone number (contact, emergency contact, or the shop)
        hold     -> loop: vendor-events "status" until the shop's answers are in
        hangup   -> disconnect
```

| Capability            | On Connect                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Shop check         | Model proposes, caller presses 1. `StartOutboundVoiceContact` dials the shop on the **vendor flow**: vendor-events marks it answered, arms the Q&A cap, speaks the disclosure; the same Lex bot runs with role `vendor` and the `record_answers` tool. The caller hears a hold loop, then the summary; 1 transfers to the shop. |
| B. Directions         | Unchanged tools (Amazon Location). Steps are rewritten into Hindi by the model.                                                                                                                                                                                                                                                 |
| C. Reminders          | EventBridge Scheduler -> reminder-worker -> Step Functions -> `StartOutboundVoiceContact` on the **reminder flow** (keypad 1 done, 2 snooze, 9 repeat) -> reminder-result -> task token. One retry after 5 minutes, then the reminder is marked failed. No SMS.                                                                 |
| D. Contacts/emergency | Model proposes (or the caller presses 0), caller presses 1 (and the PIN for emergency), then the inbound flow transfers to the contact.                                                                                                                                                                                         |

Side effects run only from a keypad event: the model returns a pending action, the code hook asks for 1 or 2, and only the DTMF turn produces a transfer, a shop call or a reminder.

Call caps: Connect has no per-call time limit, so the **call-cap state machine** (Wait, then `connect:StopContact`) is started for every transfer (`DEMO_MAX_BRIDGE_SECONDS` + ring time) and for every shop Q&A call (`VENDOR_QA_MAX_SECONDS`). Daily limits per user (shop checks 5, transfers 10, reminders 10) are atomic counters on the users table.

Kill switch: `scripts/kill-switch.sh` sets SSM `/klikn/connect/kill_switch` to `true`; agent-turn then says goodbye and hangs up (cached for 30 s). `scripts/kill-switch.sh off` reverts it.

## Blocker: AISPL account cannot create Connect instances

Account `506194363569` (us-east-1) passed `preflight.sh` (Connect, Lex V2, Bedrock, Location, Scheduler and Step Functions all allowed). The first `terraform apply` then failed on `module.connect.aws_connect_instance.this`:

```text
Error: creating Connect Instance: operation error Connect: CreateInstance, https response error StatusCode: 400,
RequestID: f3b020c4-1312-4f43-94e4-820387730c59, InvalidRequestException: You're signed in with an AWS account that
was provided by AISPL. These accounts cannot create Amazon Connect instances. Sign in using an account provided by
AWS, and then try to create an instance. Please contact support if you need further assistance.
```

- Denied action: `connect:CreateInstance`. Not an SCP or IAM denial: AWS refuses Connect instances for accounts contracted with AISPL (Amazon Internet Services Private Limited, India).
- Not worked around. Connect needs an account contracted with AWS Inc. (a non-India billing address and payment method at sign-up), or an AWS support case for this account.
- The workshop account `586499578097` still denies `connect:ListInstances` and `lex:ListBots` through SCP `p-k88t7cc9`.
- The partial apply (48 resources: Lex bot and intents, Lambdas, IAM, SSM, DynamoDB tables, logs bucket, SQS, budget) was destroyed the same day with `terraform destroy`. Only the empty state bucket `klikn-tfstate-506194363569` remains.
- Next: deploy in an account contracted with AWS Inc. that someone outside India owns, through an IAM user and a local CLI profile.

Decision (gate accepted): Hindi through **Amazon Connect agentic voice**, not Nova Sonic speech-to-speech. Lex V2 bot with `hi_IN` and `en_IN` locales, Advanced speech model, multilingual feminine voice **Katie** (fallback Gemma, then Brooke). Inbound first: callers dial one claimed US local DID.

## Layout

| Path                                | What                                                                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `infra/modules/connect`             | Connect instance, hours, queue, claimed DID, Lambda associations, flow log group, Lex bot, locales, the `Converse` intent and its `AMAZON.FreeFormInput` slot, inbound, vendor and reminder flows, number association. |
| `infra/modules/connect/flows`       | `inbound`, `vendor`, `reminder` `.json.tftpl`, plus `../slot-prompts.json`, generated by `scripts/connect/gen-flows.ts` from `services/connect-lambdas/src/flows/*.ts`. Text comes from `packages/shared` i18n.        |
| `infra/modules/scheduler`           | Schedule group, scheduler role, reminder-worker Lambda, reminder state machine (retry once, then mark failed).                                                                                                         |
| `infra/environments/connect`        | Root stack: `data`, `budget`, `connect`, `scheduler` modules; the four other Lambdas and their IAM; call-cap state machine; kill switch and SSM config under `/klikn/connect/*`; SNS alarm topic and alarms.           |
| `services/connect-lambdas`          | `profile-lookup` and `vendor-events` and `reminder-result` (called from flows), `agent-turn` (Lex code hook), `reminder-worker` (scheduler and state machine).                                                         |
| `packages/agent`                    | `TurnEngine`, tools, managers (shop check, reminders, directions, contacts), Bedrock Converse adapter, explicit call and vendor state machines.                                                                        |
| `scripts/connect/release-bot.sh`    | Steps Terraform cannot do: build locales, create a version, create or update alias `live` with the agent-turn code hook, associate it with Connect.                                                                    |
| `scripts/connect/unrelease-bot.sh`  | Reverse of the above, run before destroy.                                                                                                                                                                              |
| `scripts/connect/build-lambdas.mjs` | Bundles the five Lambdas to `dist/connect-lambdas/*.zip`.                                                                                                                                                              |
| `scripts/connect/preflight.sh`      | Read-only access check (refuses the Klik account `586499578097`).                                                                                                                                                      |

## Steps outside Terraform

Terraform AWS provider 6.75.0 has no support for these. Each one is a script or a console step.

| Step                                    | Why not Terraform                                                                                                                        | How                                                                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Build bot locales                       | No resource.                                                                                                                             | `release-bot.sh`: `aws lexv2-models build-bot-locale`                                                                                     |
| Create a bot version                    | `aws_lexv2models_bot_version` exists but needs built locales.                                                                            | `release-bot.sh`: `aws lexv2-models create-bot-version --bot-version-locale-specification hi_IN={sourceBotVersion=DRAFT},...`             |
| Bot alias with the Lambda code hook     | No `aws_lexv2models_bot_alias` resource.                                                                                                 | `release-bot.sh`: `aws lexv2-models create-bot-alias` / `update-bot-alias --bot-alias-locale-settings`                                    |
| Associate the Lex V2 alias with Connect | `aws_connect_bot_association` supports Lex V1 only.                                                                                      | `release-bot.sh`: `aws connect associate-bot --instance-id ... --lex-v2-bot AliasArn=...`                                                 |
| Advanced speech model on each locale    | Not in the provider. `update-bot-locale --speech-recognition-settings` accepts only `Standard`, `Neural`, `Deepgram` in AWS CLI 2.36.49. | **Console**: Lex bot > locale > Speech configuration > Advanced. Then rerun `release-bot.sh`.                                             |
| Set voice to agentic voice Katie        | The flow language `UpdateContactTextToSpeechVoice` action documents no agentic voice provider field.                                     | **Console**: edit the inbound flow, Set voice block, provider Amazon Connect agentic voice, language Hindi, voice Katie. Export the flow. |

The Terraform-managed flow uses Polly **Kiara** (Generative, `hi-IN`, feminine) as the fallback voice. After the console change, export the flow JSON and compare it with the template. If the export shows the agentic voice fields, they go into `inbound.ts` and the console step goes away. Until then, a later `terraform apply` puts Kiara back, so make both console changes last, right before testing or recording, and do not apply again afterwards. Test with Kiara first: Hindi quality matters more than the voice name.

## UNVERIFIED

Each item could only be confirmed with a real call in an account where Connect and Lex are allowed.

1. Agentic voice in flow JSON: whether `UpdateContactTextToSpeechVoice` accepts Katie, and with which engine or provider value.
2. Advanced speech model through any API (CLI enum lacks it, see above).
3. Whether `associate-bot` through the API updates the alias resource policy the way the console does. `release-bot.sh` prints the policy so this can be checked.
4. `codeHookInterfaceVersion` `"1.0"` on the alias code hook (the CLI help lists the field but not its values).
5. Connect writes flow logs to `/aws/connect/<instance alias>`. The module pre-creates that log group with 3-day retention. If Connect uses another name, it creates its own group with no retention.
6. Lex `voice_settings.engine = "generative"` for Kiara on `hi_IN` and `en_IN` through the provider.
7. Whether `terraform destroy` can delete the bot while the default `TestBotAlias` exists. `unrelease-bot.sh` removes the `live` alias and versions first.
8. Whether Connect's `associate-lambda-function` adds its own Lambda permission. The stack adds an explicit `connect.amazonaws.com` permission scoped to the instance ARN either way.
9. Whether `StopContact` on the caller's contact ends a call that has been transferred with Transfer to phone number (the call cap relies on it). If not, the cap only ends the shop Q&A calls.
10. Flow JSON shapes written from the Flow language reference but not yet imported: `Loop` (`LoopCount`, conditions `ContinueLooping`/`DoneLooping`), `Compare` on `$.Lex.SessionAttributes.action`, `GetParticipantInput` with `StoreInput: False`, `TransferParticipantToThirdParty` with `ContinueFlowExecution` and the error types `CallFailed` and `ConnectionTimeLimitExceeded`, and `$.CustomerEndpoint.Address` as a Lex session attribute value. Connect rejects a bad flow at `terraform apply`, so errors show up there.
11. `AMAZON.FreeFormInput` in the `hi_IN` locale, and Lex accepting `ElicitSlot` for that slot from the code hook without a slot priority on the intent.
12. Lex DTMF session attributes `x-amz-lex:dtmf:max-length:Converse:utterance` and `x-amz-lex:dtmf:end-character:Converse:utterance` (1 key normally, up to 8 ending in # for the PIN), and `inputMode = "DTMF"` with the digits in `inputTranscript`.
13. First turn: with one intent and an NLU threshold of 0.01, Lex should always pick `Converse`. If it picks `FallbackIntent`, Lex closes without the code hook and the flow replays "I did not understand" (up to 3 times).
14. Lex V2 waits about 30 s for a code hook. agent-turn allows 3 Bedrock rounds of 8 s each; slow turns would end the bot block with an error.
15. A shop that does not answer: Connect gives no callback, so the check is failed after 40 s by the hold loop's status poll (`expireIfStale`).
16. A caller who hangs up during the shop call: vendor turns check `DescribeContact` for `DisconnectTimestamp` and then stop the shop call.
17. A reminder call that is not answered never reaches the reminder flow; the state machine treats the 120 s task timeout as no answer and retries once.
18. Bedrock model access for `agent_model_id` (default `amazon.nova-lite-v1:0`, on-demand in us-east-1) must be enabled in the console once per account.

## Ordered commands (nothing here has been run)

PowerShell, from the repo root, with credentials for the **target** account (not `586499578097`). Steps 3 to 8 create resources that cost money.

```powershell
# 0. Check access (read-only)
$env:AWS_PROFILE = "<target-profile>"; $env:AWS_REGION = "us-east-1"
sh scripts/connect/preflight.sh

# 1. State bucket (once per account)
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply -var app_region=us-east-1

# 2. Config and bundles
Copy-Item infra/environments/connect/backend.hcl.example infra/environments/connect/backend.hcl          # fill bucket from bootstrap output
Copy-Item infra/environments/connect/terraform.tfvars.example infra/environments/connect/terraform.tfvars  # fill alert_email; vendor_number_override = your phone for demos
npm install
npm run build
npx tsx scripts/connect/gen-flows.ts
node scripts/connect/build-lambdas.mjs
#    Console, once: Bedrock > Model access > enable the agent_model_id model (Nova Lite by default).

# 3. Apply 1: instance, number, queue, tables, Lambdas, bot, reminder flow (no inbound or vendor flow yet)
terraform -chdir=infra/environments/connect init -backend-config=backend.hcl
terraform -chdir=infra/environments/connect plan -out tfplan
terraform -chdir=infra/environments/connect apply tfplan

# 4. Release the bot (build, version, alias, associate). Prints lex_bot_alias_id.
sh scripts/connect/release-bot.sh

# 5. Apply 2: put lex_bot_alias_id in terraform.tfvars, then
terraform -chdir=infra/environments/connect plan -out tfplan
terraform -chdir=infra/environments/connect apply tfplan

# 6. First call, with the Terraform fallback voice (Polly Kiara) and the default speech model.
#    Judge Hindi quality here. This call is also the test of the UNVERIFIED items.
terraform -chdir=infra/environments/connect output -raw phone_number

# 7. Last, right before testing or recording, in the console:
#    a. Lex locale hi_IN and en_IN: Speech configuration > Advanced
#    b. sh scripts/connect/release-bot.sh   (rebuilds and publishes a new version on alias live)
#    c. Inbound flow: Set voice block > Amazon Connect agentic voice, Hindi, Katie. Publish.
#    Do not run terraform apply after this: it puts the flow back to Kiara.

# 8. Destroy the Connect stack only (runs unrelease-bot.sh, then terraform destroy)
make connect-destroy
```

`make connect-destroy` runs `scripts/connect/unrelease-bot.sh` first, then `terraform destroy` on `infra/environments/connect`. The Makefile also has `connect-build`, `connect-plan`, `connect-deploy` and `connect-release`. The old `make plan/deploy/destroy` targets for the Twilio stack are gone.

Confirm the SNS email subscription after apply 1, or the alarms reach nobody. Reminder calls and shop calls to Indian numbers need the +91 country allowlist case (see Gate results); until then, test with `vendor_number_override` set to a US number or seed US phones.

### First call checklist

- Record any failure with the exact error: the release script output, the CloudWatch flow log under `/aws/connect/<instance alias>`, and the Lambda logs under `/aws/lambda/klikn-connect-*`. Check each against the UNVERIFIED list above.
- The number is a US local DID. If a call from an Indian SIM does not connect, call any other US number from the same SIM. If that also fails, the SIM's international calling is the problem, not Connect.

## Cost drivers

Idle: the claimed DID (daily charge), CloudWatch logs, SSM standard parameters (free), DynamoDB 5/5 provisioned per table (7 tables plus indexes, covered by the free tier in a fresh account). The Connect instance, Lex bot, Lambdas, state machines and schedules cost nothing while idle.

Per call: Connect voice usage per minute (inbound and every outbound leg: shop, transfer, reminder), US DID telephony per minute plus outbound telephony to the called country, Lex speech requests, Polly speech, Bedrock tokens (a few hundred per turn on Nova Lite), Lambda, Step Functions transitions, Location place and route requests. See [Amazon Connect pricing](https://aws.amazon.com/connect/pricing/) and [Amazon Lex pricing](https://aws.amazon.com/lex/pricing/). The budget alert fires at 10 USD.

## Gate results

Checked 2026-12-20 against the AWS documentation and AWS CLI 2.36.49.

| Check                                  | Result                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                                | Not checked. No usable credentials for a target account. The Klik account `586499578097` denies Connect (`connect:ListInstances`) and Lex (`lex:ListBots`) through SCP `p-k88t7cc9`.                                                                                                                                                                                                  |
| Hindi with Nova Sonic speech-to-speech | Not supported in Connect per the docs (voices Matthew, Amy, Olivia, Lupe only).                                                                                                                                                                                                                                                                                                       |
| Hindi with agentic voice               | Supported. `hi_IN` is marked for AI agents and agentic voice. Katie, Brooke, Gemma (feminine) and Blake, Ronald (masculine) speak Hindi. Sources: [supported languages](https://docs.aws.amazon.com/connect/latest/adminguide/supported-languages.html), [agentic voice configuration](https://docs.aws.amazon.com/connect/latest/adminguide/agentic-voice-configuration-guide.html). |
| Region                                 | Agentic voice is available in us-east-1 (the default `region` variable).                                                                                                                                                                                                                                                                                                              |
| Outbound without an agent queue        | `StartOutboundVoiceContact` needs `--source-phone-number` when `--queue-id` is omitted.                                                                                                                                                                                                                                                                                               |
| Outbound calls to India                | Not allowed by default from us-east-1. Needs a support case: Account and billing > Connect (Number Management) > Country Allowlisting for Outbound Calls, India (+91).                                                                                                                                                                                                                |
| Concurrent calls                       | Default quota 10 per instance.                                                                                                                                                                                                                                                                                                                                                        |

## Preflight

`scripts/connect/preflight.sh` is read-only (list calls only) and refuses to run against `586499578097`.

```sh
export AWS_PROFILE=<target-profile>
export AWS_REGION=us-east-1
sh scripts/connect/preflight.sh
```
