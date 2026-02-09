from django.apps import AppConfig


class ApiConfig(AppConfig):
    name = 'api'

    def ready(self):
        import sys

        # Avoid loading heavy ML dependencies during management commands.
        skip_commands = {
            "migrate",
            "makemigrations",
            "collectstatic",
            "createsuperuser",
            "shell",
            "test",
        }
        if any(cmd in sys.argv for cmd in skip_commands):
            return

        from .ml.model_loader import warmup

        warmup()
