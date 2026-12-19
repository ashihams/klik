# data

Stage 1. DynamoDB tables, the call-events queue, and the logs bucket.

The seven tables named in the spec. TTL is enabled on `call_sessions`, `nav_sessions`, and `vendor_checks`. Point-in-time recovery is off. Encryption is the default AWS owned key, not a customer-managed key.

Every table and GSI is provisioned at 5 read and 5 write. Seven tables and two GSIs come to 45 RCU and 45 WCU. The cache table from the spec is left out. Stage 4 keeps maps results in process memory for 24 hours. Numbers live in `capacity.json`. A unit test and a Terraform `check` both require 5/5.

SQS: `call-events` redrives to a DLQ after 3 receives. SSE is SQS-managed.

S3: `force_destroy`, public access blocked, SSE-S3, objects expire after 7 days. No log groups are created in this module; later modules set retention to 3 days when they create one.
