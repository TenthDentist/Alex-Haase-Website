resource "google_monitoring_notification_channel" "budget" {
  display_name = "Alex Haase website budget"
  project      = var.project_id
  type         = "email"

  labels = {
    email_address = var.budget_alert_email
  }

  depends_on = [google_project_service.required]
}

resource "google_billing_budget" "project" {
  billing_account = var.billing_account_id
  display_name    = "Alex Haase website"

  budget_filter {
    projects = ["projects/${data.google_project.project.number}"]
  }

  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.budget_amount_usd)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 0.8
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 1
    spend_basis       = "CURRENT_SPEND"
  }

  all_updates_rule {
    monitoring_notification_channels = [
      google_monitoring_notification_channel.budget.id,
    ]
    disable_default_iam_recipients = false
  }

  depends_on = [google_project_service.required]
}
