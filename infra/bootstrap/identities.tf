resource "google_service_account" "plan" {
  account_id   = "gha-plan"
  project      = var.project_id
  display_name = "GitHub OpenTofu plan"
  description  = "Reads production configuration and locks state. Does not change cloud resources."

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "apply" {
  account_id   = "gha-apply"
  project      = var.project_id
  display_name = "GitHub OpenTofu apply"
  description  = "Applies the production stack. Cannot administer the workload identity pool or read the auth secret."

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "deploy" {
  account_id   = "gha-deploy"
  project      = var.project_id
  display_name = "GitHub application deploy"
  description  = "Publishes images and updates the existing Cloud Run service and migration job."

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_project_iam_custom_role" "plan_storage_reader" {
  role_id     = "ahwPlanStorageReader"
  title       = "Plan storage metadata reader"
  description = "Read bucket metadata and IAM for OpenTofu plan. Does not read object bytes."
  permissions = [
    "storage.buckets.get",
    "storage.buckets.getIamPolicy",
    "storage.buckets.list",
  ]

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_project_iam_custom_role" "plan_secret_reader" {
  role_id     = "ahwPlanSecretReader"
  title       = "Plan secret metadata reader"
  description = "Read secret metadata and IAM. Does not read secret payloads."
  permissions = [
    "secretmanager.secrets.get",
    "secretmanager.secrets.getIamPolicy",
  ]

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_project_iam_custom_role" "apply_storage_buckets" {
  role_id     = "ahwApplyStorageBuckets"
  title       = "Apply bucket configuration"
  description = "Create and configure buckets without reading or deleting object bytes."
  permissions = [
    "storage.buckets.create",
    "storage.buckets.get",
    "storage.buckets.getIamPolicy",
    "storage.buckets.list",
    "storage.buckets.setIamPolicy",
    "storage.buckets.update",
  ]

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_project_iam_custom_role" "apply_secret_iam" {
  role_id     = "ahwApplySecretIam"
  title       = "Apply secret IAM"
  description = "Bind accessors on an existing secret. Does not read or create secret versions."
  permissions = [
    "secretmanager.secrets.get",
    "secretmanager.secrets.getIamPolicy",
    "secretmanager.secrets.setIamPolicy",
  ]

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_project_iam_custom_role" "apply_service_accounts" {
  role_id     = "ahwApplyServiceAccounts"
  title       = "Apply service account manager"
  description = "Create runtime service accounts and set their IAM. Does not create keys or delete accounts."
  permissions = [
    "iam.serviceAccounts.create",
    "iam.serviceAccounts.get",
    "iam.serviceAccounts.getIamPolicy",
    "iam.serviceAccounts.list",
    "iam.serviceAccounts.setIamPolicy",
    "iam.serviceAccounts.update",
  ]

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

locals {
  plan_roles = [
    "roles/browser",
    "roles/iam.securityReviewer",
    "roles/iam.serviceAccountViewer",
    "roles/iam.roleViewer",
    "roles/cloudsql.viewer",
    "roles/run.viewer",
    "roles/artifactregistry.reader",
    "roles/secretmanager.viewer",
    "roles/serviceusage.serviceUsageViewer",
    "roles/serviceusage.serviceUsageConsumer",
    "roles/monitoring.viewer",
  ]

  apply_roles = [
    "roles/run.admin",
    "roles/cloudsql.admin",
    "roles/artifactregistry.admin",
    "roles/serviceusage.serviceUsageAdmin",
    "roles/resourcemanager.projectIamAdmin",
    "roles/monitoring.notificationChannelEditor",
    "roles/iam.roleViewer",
  ]
}

resource "google_project_iam_member" "plan" {
  for_each = toset(local.plan_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_project_iam_member" "plan_storage" {
  project = var.project_id
  role    = google_project_iam_custom_role.plan_storage_reader.id
  member  = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_project_iam_member" "plan_secret" {
  project = var.project_id
  role    = google_project_iam_custom_role.plan_secret_reader.id
  member  = "serviceAccount:${google_service_account.plan.email}"
}

resource "google_project_iam_member" "apply" {
  for_each = toset(local.apply_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_project_iam_member" "apply_storage" {
  project = var.project_id
  role    = google_project_iam_custom_role.apply_storage_buckets.id
  member  = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_project_iam_member" "apply_secret" {
  project = var.project_id
  role    = google_project_iam_custom_role.apply_secret_iam.id
  member  = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_project_iam_member" "apply_service_accounts" {
  project = var.project_id
  role    = google_project_iam_custom_role.apply_service_accounts.id
  member  = "serviceAccount:${google_service_account.apply.email}"
}

resource "google_project_iam_member" "deploy_run" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = "serviceAccount:${google_service_account.deploy.email}"
}

resource "google_project_iam_member" "deploy_usage" {
  project = var.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:${google_service_account.deploy.email}"
}
