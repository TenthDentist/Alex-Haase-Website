resource "google_artifact_registry_repository" "app" {
  repository_id = "app"
  location      = var.region
  project       = var.project_id
  format        = "DOCKER"
  description   = "Application images for the Nuxt service and the migration job."

  labels = {
    application = "alex-haase-website"
  }

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_artifact_registry_repository_iam_member" "deploy" {
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.app.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${data.google_service_account.deploy.email}"
}
