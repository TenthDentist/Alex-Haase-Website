locals {
  web_env = merge(local.shared_env, {
    APP_RUNTIME                        = "web"
    CLOUD_SQL_INSTANCE_CONNECTION_NAME = google_sql_database_instance.main.connection_name
    DB_USER                            = local.web_database_user
  })

  migrate_env = merge(local.shared_env, {
    APP_RUNTIME                        = "migrate"
    CLOUD_SQL_INSTANCE_CONNECTION_NAME = google_sql_database_instance.main.connection_name
    DB_USER                            = local.migrate_database_user
  })
}

resource "google_cloud_run_v2_service" "web" {
  name                = "web"
  location            = var.region
  project             = var.project_id
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = true

  template {
    service_account                  = google_service_account.web.email
    timeout                          = "3600s"
    max_instance_request_concurrency = var.cloud_run_concurrency

    scaling {
      min_instance_count = var.cloud_run_min_instances
      max_instance_count = var.cloud_run_max_instances
    }

    containers {
      image = var.placeholder_image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = var.cloud_run_cpu
          memory = var.cloud_run_memory
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      dynamic "env" {
        for_each = local.web_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "BETTER_AUTH_SECRET"
        value_source {
          secret_key_ref {
            secret  = data.google_secret_manager_secret.auth.secret_id
            version = var.auth_secret_version
          }
        }
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  labels = {
    application = "alex-haase-website"
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.web,
    google_secret_manager_secret_iam_member.web,
    google_service_account_iam_member.apply_web,
    google_sql_user.web,
    google_sql_database.app,
    google_storage_bucket_iam_policy.files,
  ]

  lifecycle {
    prevent_destroy = true
    ignore_changes = [
      client,
      client_version,
      template[0].containers[0].image,
    ]
  }
}

resource "google_cloud_run_v2_service_iam_member" "public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_job" "migrate" {
  name                = "migrate"
  location            = var.region
  project             = var.project_id
  deletion_protection = true

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.migrate.email
      timeout         = "600s"
      max_retries     = 1

      containers {
        image   = var.placeholder_image
        command = ["node"]
        args    = ["migrate.mjs"]

        resources {
          limits = {
            cpu    = "1"
            memory = var.cloud_run_memory
          }
        }

        dynamic "env" {
          for_each = local.migrate_env
          content {
            name  = env.key
            value = env.value
          }
        }

        env {
          name = "BETTER_AUTH_SECRET"
          value_source {
            secret_key_ref {
              secret  = data.google_secret_manager_secret.auth.secret_id
              version = var.auth_secret_version
            }
          }
        }
      }
    }
  }

  labels = {
    application = "alex-haase-website"
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.migrate,
    google_secret_manager_secret_iam_member.migrate,
    google_service_account_iam_member.apply_migrate,
    google_sql_user.migrate,
    google_sql_database.app,
  ]

  lifecycle {
    prevent_destroy = true
    ignore_changes = [
      client,
      client_version,
      template[0].template[0].containers[0].image,
    ]
  }
}

resource "google_cloud_run_domain_mapping" "public" {
  for_each = var.enable_domain_mapping ? toset(local.custom_hosts) : toset([])

  name     = each.value
  location = var.region
  project  = var.project_id

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.web.name
  }

  depends_on = [google_cloud_run_v2_service_iam_member.public]
}
