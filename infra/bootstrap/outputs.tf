output "state_bucket" {
  description = "OpenTofu state bucket."
  value       = google_storage_bucket.state.name
}

output "workload_identity_provider" {
  description = "Value for the GitHub variable GCP_WORKLOAD_IDENTITY_PROVIDER."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "plan_service_account" {
  value = google_service_account.plan.email
}

output "apply_service_account" {
  value = google_service_account.apply.email
}

output "deploy_service_account" {
  value = google_service_account.deploy.email
}

output "auth_secret_id" {
  description = "Secret resource. The version payload is added by hand and is not in state."
  value       = google_secret_manager_secret.auth.secret_id
}
