locals {
  default_run_host = "web-${data.google_project.project.number}.${var.region}.run.app"
  custom_hosts     = distinct(compact(concat([var.canonical_domain], var.extra_public_hosts)))
  canonical_host   = var.canonical_domain != "" ? var.canonical_domain : local.default_run_host
  trusted_hosts    = distinct(concat([local.canonical_host], local.custom_hosts))
  trusted_origins = [
    for host in local.trusted_hosts : "https://${host}"
  ]

  # Cloud SQL drops .gserviceaccount.com so the PostgreSQL name stays within 63 characters.
  # grants.sql hardcodes these two names. Change both together.
  web_database_user     = "web-runtime@${var.project_id}.iam"
  migrate_database_user = "db-migrate@${var.project_id}.iam"

  image_repository = "${var.region}-docker.pkg.dev/${var.project_id}/app/web"

  shared_env = {
    DEPLOYMENT_ENV              = "production"
    BETTER_AUTH_URL             = "https://${local.canonical_host}"
    BETTER_AUTH_TRUSTED_ORIGINS = join(",", local.trusted_origins)
    DB_CONNECTION_MODE          = "cloud-sql"
    DB_NAME                     = "alexhaase"
    STORAGE_MODE                = "gcp"
    STORAGE_BUCKET              = var.files_bucket_name
    GCP_PROJECT_ID              = var.project_id
    GCS_LOCATION                = var.region
  }
}