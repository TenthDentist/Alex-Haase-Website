resource "google_secret_manager_secret" "auth" {
  secret_id = "better-auth-secret"
  project   = var.project_id

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  labels = {
    application = "alex-haase-website"
  }

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}
