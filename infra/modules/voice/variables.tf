variable "project" {
  description = "Project tag."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment name."
  type        = string
  default     = "demo"
}

variable "tags" {
  description = "Extra tags merged onto resources when this module is implemented."
  type        = map(string)
  default     = {}
}

variable "voice_desired_count" {
  description = "Fargate desired count. The ECS service is created in Stage 2. Default 0."
  type        = number
  default     = 0
}
