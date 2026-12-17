from rest_framework.authentication import SessionAuthentication


class SessionAuth(SessionAuthentication):
    """Session auth that answers 401 (not 403) when no one is logged in.

    DRF only sends 401 when the auth class names a WWW-Authenticate scheme.
    The frontend redirects to /login on 401.
    """

    def authenticate_header(self, request):
        return "Session"
