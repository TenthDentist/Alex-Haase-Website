output "files_bucket" {
  value = google_storage_bucket.files.name
}

output "sql_connection_name" {
  value = google_sql_database_instance.main.connection_name
}

output "web_database_user" {
  description = "Must match the web user in infra/production/grants.sql."
  value       = local.web_database_user
}

output "migrate_database_user" {
  description = "Must match the migrate user in infra/production/grants.sql."
  value       = local.migrate_database_user
}

output "web_service_account" {
  value = google_service_account.web.email
}

output "migrate_service_account" {
  value = google_service_account.migrate.email
}

output "image_repository" {
  value = local.image_repository
}

output "service_name" {
  value = google_cloud_run_v2_service.web.name
}

output "service_uri" {
  description = "Hash-based default run.app address. Not a trusted sign-in or upload origin; use canonical_url instead."
  value       = google_cloud_run_v2_service.web.uri
}

output "job_name" {
  value = google_cloud_run_v2_job.migrate.name
}

output "canonical_url" {
  description = "Canonical site origin used for BETTER_AUTH_URL. Uses the deterministic run.app host until canonical_domain is set."
  value       = "https://${local.canonical_host}"
}

output "trusted_origins" {
  value = local.trusted_origins
}

output "domain_records" {
  description = "DNS records Cloud Run requires for each mapped host."
  value = {
    for host, mapping in google_cloud_run_domain_mapping.public :
    host => [
      for record in try(mapping.status[0].resource_records, []) : {
        type   = record.type
        name   = record.name
        rrdata = record.rrdata
      }
    ]
  }
}
