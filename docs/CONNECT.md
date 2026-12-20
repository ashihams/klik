# Klikn on Amazon Connect

Status: **Step 0 gate. Stopped: Hindi with Nova Sonic speech-to-speech is not supported in Amazon Connect according to the current AWS documentation.** Nothing has been built or applied. Branch `connect-migration`; the Twilio version is tagged `legacy-twilio`.

## Gate results

Checked 2026-12-20 against the AWS documentation and AWS CLI 2.36.49.

| Check                                                | Result                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                                              | Not checked. No `AWS_PROFILE` is set. The `default` profile returns `InvalidClientTokenId`. The only other profile, `ashiha`, is the Klik account `586499578097`, which is excluded.                                                                                                                                                                                                                                       |
| Connect allowed                                      | Unknown for the target account. In the Klik account it is denied by SCP `p-k88t7cc9` (`connect:ListInstances`).                                                                                                                                                                                                                                                                                                            |
| Lex allowed                                          | Unknown for the target account. In the Klik account it is denied by the same SCP (`lex:ListBots`).                                                                                                                                                                                                                                                                                                                         |
| Bedrock, Location, Scheduler, Step Functions allowed | Unknown for the target account. Run `scripts/connect/preflight.sh`.                                                                                                                                                                                                                                                                                                                                                        |
| Hindi with Nova Sonic speech-to-speech               | **Not supported per the docs.** Connect's Nova Sonic speech-to-speech supports four voices: Matthew (en-US), Amy (en-GB), Olivia (en-AU) and Lupe (es-US). Kiara and Hindi are not listed. Details below.                                                                                                                                                                                                                  |
| Hindi without Nova Sonic                             | Supported through Amazon Connect agentic voice (Advanced ASR plus expressive voices). This is a different speech model, not Nova Sonic.                                                                                                                                                                                                                                                                                    |
| Region                                               | Connect agentic voice: us-east-1, us-west-2, eu-central-1, eu-west-2, ap-southeast-2, ap-northeast-2, ap-northeast-1, ap-southeast-1, ca-central-1. Nova 2 Sonic through Connect: those Bedrock regions plus Singapore, London, Seoul and Frankfurt. us-east-1 covers both.                                                                                                                                                |
| StartOutboundVoiceContact without an agent queue     | Possible. Required: `--destination-phone-number`, `--contact-flow-id`, `--instance-id`. `--queue-id` is optional, but if it is omitted, `--source-phone-number` (E.164, a number claimed by the instance) is required. `--ring-timeout-in-seconds` is available. Answering-machine detection needs `--traffic-type CAMPAIGN` and an outbound campaign.                                                                     |
| Transfer to an external number                       | The **Transfer to phone number** flow block. It has a ring timeout, a caller ID number from the instance, optional DTMF, and "Resume flow after disconnect". Branches: Success, Call failed, Timeout, Error. Allowed in inbound, customer queue, transfer to agent and transfer to queue flows. The ring timeout is not a call duration limit, so the 120 s cap needs another mechanism. To verify in step 2.              |
| Outbound calls to India                              | **Not allowed by default.** Instances in us-east-1 can call the US, Canada, Mexico, Puerto Rico and the UK. India needs a support case: Account and billing > Service "Connect (Number Management)" > Category "Country Allowlisting for Outbound Calls", listing India (+91, IN). AWS reviews each request; small quota requests can be approved in hours. Calls to India also need a caller ID number from the instance. |
| Concurrent calls                                     | Default quota: 10 active calls per instance (adjustable).                                                                                                                                                                                                                                                                                                                                                                  |
| Pricing drivers                                      | Connect voice usage per minute (inbound and outbound), telephony per minute by country (India outbound is the main one), the claimed number per day, Lex speech requests, Polly or agentic voice speech, Lambda, DynamoDB, Location place and route requests. See [Amazon Connect pricing](https://aws.amazon.com/connect/pricing/) and [Amazon Lex pricing](https://aws.amazon.com/lex/pricing/).                         |

## How Nova Sonic is used in Connect

AWS documents two related approaches. Both use a Lex V2 bot locale as the voice layer, so the voice limits are the same.

**(a) Lex V2 bot with Nova Sonic speech-to-speech**, with intents and Lambda code hooks. Set the bot locale's speech model to Speech-to-Speech with provider Amazon Nova Sonic, then rebuild the locale. Then select a Nova Sonic voice in the flow's Set voice block (speaking style Generative). The documented voices are Matthew (en-US), Amy (en-GB), Olivia (en-AU) and Lupe (es-US). Source: [Configure Amazon Nova Sonic Speech-to-Speech](https://docs.aws.amazon.com/connect/latest/adminguide/nova-sonic-speech-to-speech.html).

**(b) Connect AI agent for self-service, with tools.** The AWS workshop enables Nova Sonic on the self-service bot in the same way and lists the same four voices. It notes that the option only appears for a supported language with Unlimited AI enabled. Source: [Amazon Connect AI Agents workshop, Nova Sonic voice](https://catalog.workshops.aws/amazon-connect-ai-agents/en-US/03-Self-Service-Track/02-agentic-experiences/01-nova-sonic/).

**Neither approach documents Hindi.** Nova 2 Sonic itself supports Hindi (`hi-IN`) with voices `kiara` and `arjun` when called through Bedrock directly, which is how the Twilio version works ([Nova 2 Sonic language support](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-language-support.html)). That support is not exposed in Connect's speech-to-speech voice list.

**What Connect does support for Hindi** is agentic voice. Connect's language table marks `hi_IN` for both AI agents and agentic voice. The multilingual agentic voices Katie, Brooke and Gemma (feminine) and Blake and Ronald (masculine) speak Hindi. The agentic voice pages do not mention Nova Sonic. Sources: [Languages supported by Connect features](https://docs.aws.amazon.com/connect/latest/adminguide/supported-languages.html), [Agentic voice configuration guide](https://docs.aws.amazon.com/connect/latest/adminguide/agentic-voice-configuration-guide.html), [Agentic voice best practices](https://docs.aws.amazon.com/connect/latest/adminguide/agentic-voice-best-practices.html).

### API and Terraform support for speech-to-speech

- AWS CLI: `aws lexv2-models create-bot-locale` and `update-bot-locale` accept `--unified-speech-settings` = `{"speechFoundationModel":{"modelArn":"...","voiceId":"..."}}`. The help text does not list the accepted models, voices or locales. Only a real call on a `hi_IN` locale would show whether the API accepts Nova Sonic with `kiara` there. That needs an account where Lex is allowed.
- Terraform AWS provider 6.75.0: `aws_lexv2models_bot_locale` has only `voice_settings` (Polly). There is no unified speech settings argument, so speech-to-speech would be a script step.

## Decision needed

The gate condition "Hindi plus Nova Sonic" is not met per the documentation, so the build (steps 1 to 6) has not started. Options:

1. **Stop here** and keep Twilio plus Bedrock Nova Sonic (tag `legacy-twilio`), which already speaks Hindi with `kiara`.
2. **Test the API anyway** in an account where Lex is allowed. Create one Lex bot with a `hi_IN` locale and call `update-bot-locale --unified-speech-settings` with Nova Sonic and `kiara`, which settles whether the docs are just behind. Idle Lex bots have no charge, but this is your call.
3. **Use Connect with Hindi agentic voice instead of Nova Sonic** (for example the feminine Katie or Gemma voice). That gives up Nova Sonic, which changes the project's premise.

## Preflight

`scripts/connect/preflight.sh` is read-only (list calls only). It refuses to run against `586499578097`.

```sh
export AWS_PROFILE=<target-profile>
export AWS_REGION=us-east-1
sh scripts/connect/preflight.sh
```

The Location check uses `location list-keys`. `packages/maps` calls the `geo-places` and `geo-routes` APIs, which have no free list call, so those are not checked separately.
