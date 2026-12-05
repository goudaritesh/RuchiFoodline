import os
from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    app_name: str = "Ruchi Foodline AI & BI Engine"
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql://postgres:postgres@127.0.0.1:5432/ruchi_foodline",
    )
    internal_api_key: str = os.getenv(
        "AI_INTERNAL_API_KEY", "change-me-internal-ai-bridge-key"
    )
    llm_provider: str = os.getenv("AI_LLM_PROVIDER", "deterministic")
    llm_api_key: str = os.getenv("AI_LLM_API_KEY", "")
    llm_model: str = os.getenv("AI_LLM_MODEL", "")
    datasets_dir: str = os.getenv(
        "DATASETS_DIR",
        str(Path(__file__).resolve().parents[2] / "datasets"),
    )
    models_dir: str = os.getenv(
        "AI_MODELS_DIR",
        str(Path(__file__).resolve().parents[1] / "models"),
    )
    reports_dir: str = os.getenv(
        "AI_REPORTS_DIR",
        str(Path(__file__).resolve().parents[1] / "reports_output"),
    )


settings = Settings()
