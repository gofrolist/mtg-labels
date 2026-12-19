"""Main entry point for MTG Label Generator application."""

from src.api.routes import create_app
from src.monitoring import init_sentry

# Before the app exists: Sentry's FastAPI integration patches how routes are built.
init_sentry()
app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8080, reload=True)
