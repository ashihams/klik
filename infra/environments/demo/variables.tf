variable "project" {
  description = "Project tag."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment tag."
  type        = string
  default     = "demo"
}

variable "owner" {
  description = "Owner tag. Set this to your name in terraform.tfvars."
  type        = string
  default     = "klikn"
}

variable "app_region" {
  description = "Region for application resources."
  type        = string
  default     = "ap-northeast-1"
}

variable "bedrock_region" {
  description = "Region for Amazon Nova 2 Sonic. Must be us-east-1, us-west-2, or ap-northeast-1."
  type        = string
  default     = "ap-northeast-1"

  validation {
    condition     = contains(["us-east-1", "us-west-2", "ap-northeast-1"], var.bedrock_region)
    error_message = "bedrock_region must be us-east-1, us-west-2, or ap-northeast-1."
  }
}

variable "nova_sonic_model_id" {
  description = "Nova 2 Sonic model id written to SSM."
  type        = string
  default     = "amazon.nova-2-sonic-v1:0"
}

variable "sonic_voice_id" {
  description = "Nova 2 Sonic voice id written to SSM. kiara is the Hindi feminine voice."
  type        = string
  default     = "kiara"
}

variable "voice_engine" {
  description = "sonic, or pipeline if the Stage 3 gate fails."
  type        = string
  default     = "sonic"

  validation {
    condition     = contains(["sonic", "pipeline"], var.voice_engine)
    error_message = "voice_engine must be sonic or pipeline."
  }
}

variable "maps_provider" {
  description = "amazon or google. Stage 4 picks the provider."
  type        = string
  default     = "amazon"

  validation {
    condition     = contains(["amazon", "google"], var.maps_provider)
    error_message = "maps_provider must be amazon or google."
  }
}

variable "public_voice_wss_url" {
  description = "Public voice WebSocket URL. Stage 2 replaces unset."
  type        = string
  default     = "unset"
}

variable "public_api_url" {
  description = "Public API URL. Stage 2 replaces unset."
  type        = string
  default     = "unset"
}

variable "default_language" {
  description = "Default spoken language."
  type        = string
  default     = "hi"
}

variable "default_city" {
  description = "Fallback city bias for place search when the user profile has none."
  type        = string
  default     = ""
}

variable "default_area" {
  description = "Fallback area bias for place search when the user profile has none."
  type        = string
  default     = ""
}

variable "twilio_from_number" {
  description = "E.164 Twilio number used for outbound vendor calls."
  type        = string
  default     = ""
}

variable "vendor_number_override" {
  description = "If set, every vendor call goes to this E.164 test number."
  type        = string
  default     = ""
}

variable "demo_max_bridge_seconds" {
  description = "Cap on a bridged call."
  type        = number
  default     = 120
}

variable "vendor_qa_max_seconds" {
  description = "Cap on a vendor question leg."
  type        = number
  default     = 60
}

variable "voice_desired_count" {
  description = "Fargate desired count. Scripts pass 0 or 1. The service is created in Stage 2."
  type        = number
  default     = 0

  validation {
    condition     = var.voice_desired_count >= 0
    error_message = "voice_desired_count must be zero or greater."
  }
}

variable "image_tag" {
  description = "Voice image tag. Changing it rebuilds and pushes through terraform_data."
  type        = string
  default     = "stage11"
}

variable "enable_nat_gateway" {
  description = "Run the voice task in private subnets behind one NAT gateway. Billed per hour while it exists."
  type        = bool
  default     = false
}

variable "enable_alb" {
  description = "Create the public voice ALB. Leave false when using ngrok."
  type        = bool
  default     = false
}

variable "domain_name" {
  description = "DNS name for the voice ALB certificate. Required when enable_alb is true."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Optional Route 53 zone for ACM DNS validation."
  type        = string
  default     = ""
}

variable "budget_limit_usd" {
  description = "Monthly AWS budget in USD."
  type        = number
  default     = 10
}

variable "budget_alert_email" {
  description = "Email for the 50, 80, and 100 percent budget alerts. Required at apply."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_alert_email))
    error_message = "budget_alert_email must be an email address."
  }
}
