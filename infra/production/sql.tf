resource "google_sql_database_instance" "main" {
  name                = "alexhaase"
  project             = var.project_id
  region              = var.region
  database_version    = "POSTGRES_17"
  deletion_protection = true

  settings {
    edition               = "ENTERPRISE"
    tier                  = var.sql_tier
    availability_type     = "ZONAL"
    disk_type             = "PD_SSD"
    disk_size             = var.sql_disk_size_gb
    disk_autoresize       = true
    disk_autoresize_limit = var.sql_disk_autoresize_limit_gb
    activation_policy     = "ALWAYS"

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = false
      start_time                     = "08:00"

      backup_retention_settings {
        retained_backups = 7
      }
    }

    maintenance_window {
      day          = 7
      hour         = 9
      update_track = "stable"
    }

    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }

    deletion_protection_enabled = true
  }

  timeouts {
    create = "40m"
    update = "40m"
    delete = "40m"
  }

  depends_on = [google_project_service.required]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_sql_database" "app" {
  name     = "alexhaase"
  project  = var.project_id
  instance = google_sql_database_instance.main.name

  lifecycle {
    prevent_destroy = true
  }
}

# database_roles is intentionally unset. Cloud SQL may grant cloudsqlsuperuser
# on create, and a later apply would overwrite any roles this resource managed.
# infra/production/grants.sql removes that grant from the web user.
resource "google_sql_user" "web" {
  name     = local.web_database_user
  project  = var.project_id
  instance = google_sql_database_instance.main.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"

  deletion_policy = "ABANDON"
}

resource "google_sql_user" "migrate" {
  name     = local.migrate_database_user
  project  = var.project_id
  instance = google_sql_database_instance.main.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"

  deletion_policy = "ABANDON"
}
