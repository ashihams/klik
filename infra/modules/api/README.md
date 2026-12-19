# api

Stage 5. HTTP API with `POST /twilio/voice` and `POST /twilio/status`.

The default stage throttles at 20 requests per second with a burst of 40. Lambdas are Node.js 20, 256 MB, and 10 seconds. Their environment holds the SSM parameter name for the Twilio auth token, not the token itself. Log retention is 3 days.

The status Lambda validates the Twilio signature and sends `{callSid, callStatus, answeredBy}` to the call-events SQS queue. Stage 7 also looks up a reminder call session and completes the Step Functions task token when the call ends without DTMF confirmation.

`terraform plan` needs the zip files from `scripts/build-lambdas.sh`.
