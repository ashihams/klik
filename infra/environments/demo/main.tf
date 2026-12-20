module "network" {
  source = "../../modules/network"

  project            = var.project
  env                = var.env
  enable_nat_gateway = var.enable_nat_gateway
}

module "data" {
  source = "../../modules/data"

  project = var.project
  env     = var.env
}

locals {
  public_voice_wss_url = (
    var.public_voice_wss_url != "" && var.public_voice_wss_url != "unset"
    ? var.public_voice_wss_url
    : var.enable_alb && var.domain_name != "" ? "wss://${var.domain_name}/media" : "unset"
  )
  public_api_url = (
    var.public_api_url != "" && var.public_api_url != "unset"
    ? var.public_api_url
    : module.api.api_url
  )
}

module "parameters" {
  source = "../../modules/parameters"

  project                 = var.project
  env                     = var.env
  app_region              = var.app_region
  bedrock_region          = var.bedrock_region
  table_names             = module.data.table_names
  call_events_queue_url   = module.data.call_events_queue_url
  logs_bucket_name        = module.data.logs_bucket_name
  nova_sonic_model_id     = var.nova_sonic_model_id
  sonic_voice_id          = var.sonic_voice_id
  voice_engine            = var.voice_engine
  maps_provider           = var.maps_provider
  public_voice_wss_url    = local.public_voice_wss_url
  public_api_url          = local.public_api_url
  default_language        = var.default_language
  demo_max_bridge_seconds = var.demo_max_bridge_seconds
  vendor_qa_max_seconds   = var.vendor_qa_max_seconds
}

module "budget" {
  source = "../../modules/budget"

  project     = var.project
  env         = var.env
  limit_usd   = var.budget_limit_usd
  alert_email = var.budget_alert_email
}

module "api" {
  source = "../../modules/api"

  project                  = var.project
  env                      = var.env
  app_region               = var.app_region
  voice_zip_path           = abspath("${path.root}/../../../dist/lambdas/twilio-voice.zip")
  status_zip_path          = abspath("${path.root}/../../../dist/lambdas/twilio-status.zip")
  public_api_url           = var.public_api_url
  public_voice_wss_url     = local.public_voice_wss_url
  call_events_queue_url    = module.data.call_events_queue_url
  call_events_queue_arn    = module.data.call_events_queue_arn
  reminders_table_name     = module.data.table_names.reminders
  call_sessions_table_name = module.data.table_names.call_sessions
}

module "scheduler" {
  source = "../../modules/scheduler"

  project                  = var.project
  env                      = var.env
  app_region               = var.app_region
  worker_zip_path          = abspath("${path.root}/../../../dist/lambdas/reminder-worker.zip")
  reminders_table_name     = module.data.table_names.reminders
  reminders_table_arn      = module.data.table_arns.reminders
  call_sessions_table_name = module.data.table_names.call_sessions
  call_sessions_table_arn  = module.data.table_arns.call_sessions
  public_voice_wss_url     = local.public_voice_wss_url
  public_api_url           = local.public_api_url
  twilio_from_number       = var.twilio_from_number
  status_lambda_role_name  = module.api.lambda_role_name
}

module "voice" {
  source = "../../modules/voice"

  project                    = var.project
  env                        = var.env
  voice_desired_count        = var.voice_desired_count
  image_tag                  = var.image_tag
  enable_alb                 = var.enable_alb
  domain_name                = var.domain_name
  route53_zone_id            = var.route53_zone_id
  vpc_id                     = module.network.vpc_id
  public_subnet_ids          = module.network.public_subnet_ids
  task_subnet_ids            = var.enable_nat_gateway ? module.network.private_subnet_ids : module.network.public_subnet_ids
  assign_public_ip           = !var.enable_nat_gateway
  alb_security_group_id      = module.network.alb_security_group_id
  task_security_group_id     = module.network.task_security_group_id
  app_region                 = var.app_region
  bedrock_region             = var.bedrock_region
  nova_sonic_model_id        = var.nova_sonic_model_id
  read_parameters_policy_arn = module.parameters.read_policy_arn
  users_table_arn            = module.data.table_arns.users
  contacts_table_arn         = module.data.table_arns.contacts
  vendor_checks_table_arn    = module.data.table_arns.vendor_checks
  call_events_queue_arn      = module.data.call_events_queue_arn
  reminders_table_arn        = module.data.table_arns.reminders
  call_sessions_table_arn    = module.data.table_arns.call_sessions
  nav_sessions_table_arn     = module.data.table_arns.nav_sessions
  schedule_group_name        = module.scheduler.schedule_group_name
  scheduler_role_arn         = module.scheduler.scheduler_role_arn
  state_machine_arn          = module.scheduler.state_machine_arn
  container_environment = {
    APP_REGION                  = var.app_region
    BEDROCK_REGION              = var.bedrock_region
    NOVA_SONIC_MODEL_ID         = var.nova_sonic_model_id
    SONIC_VOICE_ID              = var.sonic_voice_id
    VOICE_ENGINE                = var.voice_engine
    MAPS_PROVIDER               = var.maps_provider
    SSM_PREFIX                  = "/klikn"
    DEFAULT_LANGUAGE            = var.default_language
    DEFAULT_TIMEZONE            = "Asia/Kolkata"
    DEMO_MAX_BRIDGE_SECONDS     = tostring(var.demo_max_bridge_seconds)
    VENDOR_QA_MAX_SECONDS       = tostring(var.vendor_qa_max_seconds)
    PUBLIC_VOICE_WSS_URL        = local.public_voice_wss_url
    PUBLIC_API_URL              = local.public_api_url
    CALL_EVENTS_QUEUE_URL       = module.data.call_events_queue_url
    ECHO_MODE                   = "0"
    DEFAULT_CITY                = var.default_city
    DEFAULT_AREA                = var.default_area
    MAPS_GOOGLE_KEY_PARAM       = "/klikn/maps/google_key"
    TABLE_USERS                 = module.data.table_names.users
    TABLE_CONTACTS              = module.data.table_names.contacts
    TABLE_REMINDERS             = module.data.table_names.reminders
    TABLE_CALL_SESSIONS         = module.data.table_names.call_sessions
    TABLE_NAV_SESSIONS          = module.data.table_names.nav_sessions
    TABLE_VENDOR_CHECKS         = module.data.table_names.vendor_checks
    TABLE_CALL_LOG              = module.data.table_names.call_log
    TWILIO_AUTH_TOKEN_PARAM     = "/klikn/twilio/auth_token"
    TWILIO_ACCOUNT_SID_PARAM    = "/klikn/twilio/account_sid"
    TWILIO_FROM_NUMBER          = var.twilio_from_number
    VENDOR_NUMBER_OVERRIDE      = var.vendor_number_override
    DAILY_VENDOR_CHECK_LIMIT    = "5"
    DAILY_OUTBOUND_CALL_LIMIT   = "10"
    DAILY_REMINDER_LIMIT        = "10"
    NAV_OFF_ROUTE_METERS        = "150"
    REMINDER_SCHEDULE_GROUP     = module.scheduler.schedule_group_name
    REMINDER_WORKER_ARN         = module.scheduler.worker_arn
    REMINDER_SCHEDULER_ROLE_ARN = module.scheduler.scheduler_role_arn
  }
}

module "observability" {
  source = "../../modules/observability"

  project                 = var.project
  env                     = var.env
  alert_email             = var.budget_alert_email
  enable_alb              = var.enable_alb
  voice_desired_count     = var.voice_desired_count
  alb_arn_suffix          = module.voice.alb_arn_suffix
  target_group_arn_suffix = module.voice.target_group_arn_suffix
  cluster_name            = module.voice.cluster_name
  service_name            = module.voice.service_name
  dlq_name                = module.data.call_events_dlq_name
  voice_log_group_name    = module.voice.log_group_name
}
