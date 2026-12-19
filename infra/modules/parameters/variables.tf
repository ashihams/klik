variable "project" {
  description = "Project tag and name prefix."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment name."
  type        = string
  default     = "demo"
}

variable "tags" {
  description = "Extra tags merged onto resources. Provider default_tags still apply."
  type        = map(string)
  default     = {}
}

variable "app_region" {
  description = "Region stored in SSM and used in the parameter ARN."
  type        = string
}

variable "bedrock_region" {
  description = "Bedrock region stored in SSM."
  type        = string
}

variable "table_names" {
  description = "Logical table name to DynamoDB table name."
  type        = map(string)
}

variable "call_events_queue_url" {
  description = "Call-events queue URL stored in SSM."
  type        = string
}

variable "logs_bucket_name" {
  description = "Logs bucket name stored in SSM."
  type        = string
}

variable "nova_sonic_model_id" {
  description = "Nova 2 Sonic model id stored in SSM."
  type        = string
}

variable "sonic_voice_id" {
  description = "Nova 2 Sonic voice id stored in SSM. Use unset until a voice is chosen."
  type        = string
}

variable "voice_engine" {
  description = "sonic or pipeline."
  type        = string
}

variable "maps_provider" {
  description = "amazon or google."
  type        = string
}

variable "public_voice_wss_url" {
  description = "Public voice WebSocket URL. unset until Stage 2."
  type        = string
}

variable "public_api_url" {
  description = "Public API URL. unset until Stage 2."
  type        = string
}

variable "default_language" {
  description = "Default spoken language."
  type        = string
  default     = "hi"
}

variable "demo_max_bridge_seconds" {
  description = "Cap on a bridged call, stored in SSM."
  type        = number
  default     = 120
}

variable "vendor_qa_max_seconds" {
  description = "Cap on a vendor question leg, stored in SSM."
  type        = number
  default     = 60
}
