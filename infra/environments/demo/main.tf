module "network" {
  source = "../../modules/network"

  project = var.project
  env     = var.env
}

module "data" {
  source = "../../modules/data"

  project = var.project
  env     = var.env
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
  public_voice_wss_url    = var.public_voice_wss_url
  public_api_url          = var.public_api_url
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

module "voice" {
  source = "../../modules/voice"

  project             = var.project
  env                 = var.env
  voice_desired_count = var.voice_desired_count
}
