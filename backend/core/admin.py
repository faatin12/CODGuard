from django.contrib import admin

from .auth import LimitedAdminLoginForm
from .models import Assessment, Buyer, CallAttempt, Order, Seller

admin.site.login_form = LimitedAdminLoginForm


@admin.register(Seller)
class SellerAdmin(admin.ModelAdmin):
    list_display = ("shop_name", "user", "return_cost", "call_cost", "control_share")


@admin.register(Buyer)
class BuyerAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "phone_masked", "seller", "blocked_by_seller")
    list_filter = ("seller", "blocked_by_seller")
    search_fields = ("name", "phone_last3")
    # Encrypted phone and its hash are never useful to read in the admin.
    exclude = ("phone_enc", "phone_hash")


class AssessmentInline(admin.StackedInline):
    model = Assessment
    extra = 0
    readonly_fields = ("p_return", "features", "reasons", "rates", "ev_ship", "ev_call", "ev_adv",
                       "recommended", "uncertain", "model_version", "assessed_at")


class CallAttemptInline(admin.TabularInline):
    model = CallAttempt
    extra = 0
    fields = ("mode", "status", "outcome", "corrected_address", "created_at")
    readonly_fields = ("created_at",)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("id", "seller", "buyer", "product", "price", "status", "recommended", "uncertain",
                    "overridden", "is_control", "created_at")
    list_filter = ("status", "assessment__recommended", "assessment__uncertain", "assessment__overridden",
                   "is_control", "source", "seller")
    search_fields = ("product", "address_raw", "buyer__name")
    inlines = [AssessmentInline, CallAttemptInline]

    @admin.display(description="recommended")
    def recommended(self, obj):
        return getattr(getattr(obj, "assessment", None), "recommended", None)

    @admin.display(boolean=True)
    def uncertain(self, obj):
        return getattr(getattr(obj, "assessment", None), "uncertain", None)

    @admin.display(boolean=True)
    def overridden(self, obj):
        return getattr(getattr(obj, "assessment", None), "overridden", None)


@admin.register(Assessment)
class AssessmentAdmin(admin.ModelAdmin):
    list_display = ("order", "p_return", "recommended", "uncertain", "final_action", "overridden")
    list_filter = ("recommended", "uncertain", "overridden", "final_action")


@admin.register(CallAttempt)
class CallAttemptAdmin(admin.ModelAdmin):
    list_display = ("retell_call_id", "order", "mode", "status", "outcome", "created_at")
    list_filter = ("mode", "status", "outcome")
