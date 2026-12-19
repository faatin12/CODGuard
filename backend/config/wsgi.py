"""
WSGI config for config project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/wsgi/
"""

import os
import threading

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

application = get_wsgi_application()

from ml import model  # noqa: E402  (after Django is set up)

# Loading scikit-learn takes several seconds. Do it now, in the background, so the first order
# after a restart does not wait for it. Only servers import this file, not manage.py commands.
threading.Thread(target=model.load, name="load-risk-model", daemon=True).start()
