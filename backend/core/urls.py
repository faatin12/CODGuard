from django.urls import path

from . import api

# No trailing slashes: the frontend calls /api/auth/login etc. exactly as in the API contract.
urlpatterns = [
    path("auth/csrf", api.CsrfView.as_view()),
    path("auth/login", api.LoginView.as_view()),
    path("auth/register", api.RegisterView.as_view()),
    path("auth/demo", api.DemoLoginView.as_view()),
    path("auth/logout", api.LogoutView.as_view()),
    path("auth/me", api.MeView.as_view()),
    path("auth/password", api.PasswordChangeView.as_view()),
    path("seller/settings", api.SettingsView.as_view()),
    path("seller/webhook/rotate", api.RotateWebhookView.as_view()),
    path("buyers/<int:pk>/block", api.BlockBuyerView.as_view()),
    path("orders/extract", api.ExtractView.as_view()),
    path("orders/extract-image", api.TranscribeView.as_view()),
    path("orders/duplicate", api.DuplicateCheckView.as_view()),
    path("orders/import", api.OrdersImportView.as_view()),
    path("orders/outcomes/import", api.OutcomesImportView.as_view()),
    path("orders", api.OrdersView.as_view()),
    path("orders/<int:pk>", api.OrderDetailView.as_view()),
    path("orders/<int:pk>/decision", api.DecisionView.as_view()),
    path("orders/<int:pk>/calls", api.CallView.as_view()),
    path("orders/<int:pk>/chat", api.ChatView.as_view()),
    path("orders/<int:pk>/advance", api.AdvanceView.as_view()),
    path("orders/<int:pk>/outcome", api.OutcomeView.as_view()),
    path("orders/<int:pk>/address", api.AddressView.as_view()),
    path("orders/<int:pk>/cancel", api.CancelView.as_view()),
    path("reports/summary", api.SummaryView.as_view()),
    path("demo/simulate-outcomes", api.SimulateOutcomesView.as_view()),
    path("hooks/orders/<str:token>", api.StoreWebhookView.as_view()),
    path("hooks/retell", api.retell_webhook),
]
