resource "google_service_account" "web" {
  account_id   = "web-runtime"
  project      = var.project_id
  display_name = "Nuxt runtime"
  description  = "Cloud Run service identity. Creates per-user storage identities and reads the application bucket."

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "migrate" {
  account_id   = "db-migrate"
  project      = var.project_id
  display_name = "Database migrate"
  description  = "Cloud Run job identity. Applies SQL migrations and has no storage or credential permissions."

  lifecycle {
    prevent_destroy = true
  }
}

locals {
  web_project_roles = [
    "roles/cloudsql.client",
    "roles/cloudsql.instanceUser",
    "roles/iam.serviceAccountCreator",
    "roles/storage.hmacKeyAdmin",
  ]

  migrate_project_roles = [
    "roles/cloudsql.client",
    "roles/cloudsql.instanceUser",
  ]
}

resource "google_project_iam_member" "web" {
  for_each = toset(local.web_project_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.web.email}"
}

resource "google_project_iam_member" "migrate" {
  for_each = toset(local.migrate_project_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.migrate.email}"
}

resource "google_secret_manager_secret_iam_member" "web" {
  project   = var.project_id
  secret_id = data.google_secret_manager_secret.auth.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.web.email}"
}

resource "google_secret_manager_secret_iam_member" "migrate" {
  project   = var.project_id
  secret_id = data.google_secret_manager_secret.auth.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.migrate.email}"
}

resource "google_service_account_iam_member" "deploy_web" {
  service_account_id = google_service_account.web.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${data.google_service_account.deploy.email}"
}

resource "google_service_account_iam_member" "deploy_migrate" {
  service_account_id = google_service_account.migrate.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${data.google_service_account.deploy.email}"
}

# OpenTofu apply attaches these identities to Cloud Run, so the apply account
# needs the same act-as permission the deploy account has.
resource "google_service_account_iam_member" "apply_web" {
  service_account_id = google_service_account.web.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${data.google_service_account.apply.email}"
}

resource "google_service_account_iam_member" "apply_migrate" {
  service_account_id = google_service_account.migrate.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${data.google_service_account.apply.email}"
}
