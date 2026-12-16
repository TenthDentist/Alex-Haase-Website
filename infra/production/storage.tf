resource "google_storage_bucket" "files" {
  name                        = var.files_bucket_name
  location                    = var.region
  project                     = var.project_id
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  soft_delete_policy {
    retention_duration_seconds = 604800
  }

  cors {
    origin = local.trusted_origins
    method = ["GET", "HEAD", "PUT", "OPTIONS"]
    response_header = [
      "Content-Type",
      "Content-Length",
      "Content-Range",
      "Range",
      "x-goog-resumable",
    ]
    max_age_seconds = 3600
  }

  labels = {
    application = "alex-haase-website"
    purpose     = "user-files"
  }

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

# Project viewers and editors do not receive object access. Project owners do,
# so a human owner can restore an object. The runtime identity is the only
# service account with object and managed-folder access.
data "google_iam_policy" "files" {
  binding {
    role = "roles/storage.legacyBucketOwner"
    members = [
      "projectOwner:${var.project_id}",
    ]
  }

  binding {
    role = "roles/storage.legacyObjectOwner"
    members = [
      "projectOwner:${var.project_id}",
    ]
  }

  # legacyBucketReader grants storage.buckets.get so bucket.exists() works at startup.
  binding {
    role = "roles/storage.legacyBucketReader"
    members = [
      "serviceAccount:${google_service_account.web.email}",
    ]
  }

  binding {
    role = "roles/storage.objectUser"
    members = [
      "serviceAccount:${google_service_account.web.email}",
    ]
  }

  binding {
    role = "roles/storage.folderAdmin"
    members = [
      "serviceAccount:${google_service_account.web.email}",
    ]
  }
}

resource "google_storage_bucket_iam_policy" "files" {
  bucket      = google_storage_bucket.files.name
  policy_data = data.google_iam_policy.files.policy_data
}
