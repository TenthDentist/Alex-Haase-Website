data "google_project" "project" {
  project_id = var.project_id
}

data "google_secret_manager_secret" "auth" {
  secret_id = "better-auth-secret"
  project   = var.project_id
}

data "google_service_account" "deploy" {
  account_id = "gha-deploy"
  project    = var.project_id
}

data "google_service_account" "apply" {
  account_id = "gha-apply"
  project    = var.project_id
}

resource "google_project_service" "required" {
  for_each = toset([
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "artifactregistry.googleapis.com",
    "billingbudgets.googleapis.com",
    "cloudbilling.googleapis.com",
    "monitoring.googleapis.com",
  ])

  project                    = var.project_id
  service                    = each.value
  disable_on_destroy         = false
  disable_dependent_services = false
}

resource "google_project_iam_audit_config" "storage" {
  project = var.project_id
  service = "storage.googleapis.com"

  audit_log_config {
    log_type = "ADMIN_READ"
  }

  audit_log_config {
    log_type = "DATA_READ"
  }

  audit_log_config {
    log_type = "DATA_WRITE"
  }
}
