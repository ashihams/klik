# data

Stage 1. DynamoDB tables and the logs bucket.

The seven tables named in the spec. `call_sessions` and `call_log` are keyed by the Amazon Connect `contactId`. TTL is enabled on `call_sessions`, `nav_sessions`, and `vendor_checks`. Point-in-time recovery is off. Encryption is the default AWS owned key, not a customer-managed key.

Every table and GSI is provisioned at 5 read and 5 write. Seven tables and one GSI come to 40 RCU and 40 WCU. The cache table from the spec is left out; maps results stay in Lambda memory for 24 hours. Numbers live in `capacity.json`. A unit test and a Terraform `check` both require 5/5.

S3: `force_destroy`, public access blocked, SSE-S3, objects expire after 7 days. No log groups are created in this module; the stacks that create log groups set retention to 3 days.
