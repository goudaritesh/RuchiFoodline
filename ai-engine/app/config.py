import os
from pathlib import Path
from pydantic_settings import BaseSettings


def _default_datasets_dir() -> str:
    env_dir = os.getenv("DATASETS_DIR")
    if env_dir:
        return env_dir
    repo_root_datasets = Path(__file__).resolve().parents[2] / "datasets"
    if repo_root_datasets.exists():
        return str(repo_root_datasets)
    return str(Path(__file__).resolve().parents[1] / "datasets")


def _is_vercel() -> bool:
    return bool(os.getenv("VERCEL"))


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
    datasets_dir: str = _default_datasets_dir()
    models_dir: str = os.getenv(
        "AI_MODELS_DIR",
        "/tmp/ruchi-models" if _is_vercel() else str(Path(__file__).resolve().parents[1] / "models"),
    )
    reports_dir: str = os.getenv(
        "AI_REPORTS_DIR",
        "/tmp/ruchi-reports" if _is_vercel() else str(Path(__file__).resolve().parents[1] / "reports_output"),
    )


settings = Settings()
