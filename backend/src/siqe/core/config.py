"""Application settings, read from environment variables prefixed with ``SIQE_``.

Every setting is documented in ``.env.example`` at the repository root.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from siqe import __version__


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SIQE_", env_file=".env", extra="ignore")

    # Identity
    version: str = Field(default=__version__, description="Set from the git tag at image build time.")
    environment: Literal["development", "production", "test"] = "production"

    # Logging
    log_level: str = "INFO"
    log_json: bool = True

    # Storage and database (defaults to SQLite WAL on the data volume)
    data_dir: Path = Path("/data")
    database_url: str = Field(
        default="",
        description="Optional SQLAlchemy URL; defaults to sqlite+aiosqlite:///<data_dir>/siqe.db.",
    )
    static_dir: Path | None = Field(
        default=None,
        description="Directory with the built frontend SPA (index.html and assets/).",
    )

    # Workers & scheduler
    cpu_concurrency: int = Field(default=0, description="Concurrent CPU jobs; 0 means one per core.")
    worker_heartbeat_seconds: float = 60.0
    gpu_idle_exit_minutes: float = Field(
        default=10.0,
        description="Minutes of inactivity before the lazy GPU worker subprocess exits.",
    )
    warm_model_pool_size: int = Field(
        default=2,
        ge=1,
        le=8,
        description="Maximum number of PyTorch models kept warm in the GPU worker subprocess.",
    )
    ort_tensorrt: bool = Field(
        default=False,
        description="Enable ONNX Runtime TensorrtExecutionProvider when available on CUDA.",
    )
    torch_compile: bool = Field(
        default=False,
        description="Opt in to torch.compile(mode='reduce-overhead') for PyTorch models on CUDA.",
    )

    # Resource limits (see docs/robustness.md)
    max_input_megapixels: int = 250
    max_upload_mb: int = Field(default=2048, description="Largest single upload, in MB.")
    max_output_megapixels: int = Field(
        default=1000, description="Largest AI result, in megapixels (8K ×4 is 531 MP)."
    )
    gpu_vram_reserve_mb: int = Field(
        default=1536, description="VRAM kept free for the driver and fragmentation."
    )
    min_free_disk_ratio: float = 0.05

    # Import folder (optional)
    import_dir: Path = Field(default=Path("/import"), description="Import folder inside the containers.")
    import_host_path: str = Field(default="./import", description="The same folder on your computer.")
    import_scan_seconds: int = Field(default=0, description="Unused in S3 single-process mode.")
    import_settle_seconds: int = 15

    # Flows
    output_dir: Path = Field(
        default=Path("/output"), description="Where flows export files, in the containers."
    )
    output_host_path: str = Field(default="./output", description="The same folder on your computer.")
    flow_concurrency: int = Field(default=4, description="Images a flow run works on at the same time.")
    watch_poll_seconds: int = Field(
        default=10,
        ge=2,
        le=300,
        description="Seconds between watched-folder scans for active Flows.",
    )

    # Workspaces (legacy Studio/Library removed in S2; kept for /api/system compatibility)
    legacy_workspaces: Literal["on", "off"] = Field(
        default="off",
        description="Legacy flag kept for /api/system compatibility; Studio and Library were removed in S2.",
    )

    # Access
    bind: str = Field(default="127.0.0.1", description="Host interface SIQE binds to.")
    api_auth: Literal["off", "keys"] = Field(
        default="off",
        description="'keys': every client, the web app included, needs an API key. 'off': trust the network.",
    )

    # API v1 (Lucidra integration)
    path_roots: str = Field(
        default="",
        description="Read-only shared path roots for /api/v1, e.g. 'photos=/mnt/photos:ro'.",
    )
    input_retention_hours: int = Field(default=24, description="Hours before uploaded /api/v1 inputs expire.")
    output_retention_days: int = Field(default=7, description="Days before /api/v1 job outputs expire.")
    max_active_jobs_per_key: int = Field(
        default=8, description="Concurrent active /api/v1 jobs allowed per API key."
    )
    fake_models: bool = Field(
        default=False,
        description=(
            "CI test fixture mode: return deterministic synthetic /api/v1 AI outputs without weights or GPU."
        ),
    )

    # Updates (GitHub releases)
    update_repo: str = "AmerAlreyahi/super-image-quality-enhancer"
    update_check_hours: float = 6.0
    update_include_prereleases: bool = False
    github_token: SecretStr | None = None

    @property
    def resolved_database_url(self) -> str:
        """Database URL, defaulting to SQLite WAL inside ``data_dir``."""
        if self.database_url:
            return self.database_url
        return f"sqlite+aiosqlite:///{self.data_dir / 'siqe.db'}"

    @property
    def sync_database_dsn(self) -> str:
        """Plain ``postgresql://`` DSN if configured against PostgreSQL."""
        url = self.resolved_database_url
        return url.replace("postgresql+asyncpg://", "postgresql://", 1)


@lru_cache
def get_settings() -> Settings:
    return Settings()


def is_loopback(host: str) -> bool:
    """Return True if ``host`` names a loopback interface."""
    return host.strip().lower() in {"127.0.0.1", "::1", "localhost"}


def validate_bind_auth(settings: Settings) -> None:
    """Refuse to listen on a non-loopback interface without API key authentication."""
    if settings.api_auth == "off" and not is_loopback(settings.bind):
        raise RuntimeError(
            f"Refusing to start with SIQE_API_AUTH=off on non-loopback bind {settings.bind!r}. "
            "Set SIQE_API_AUTH=keys or bind to 127.0.0.1."
        )
