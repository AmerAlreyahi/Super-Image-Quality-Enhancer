"""Pydantic v2 schemas for the frozen /api/v1/ contract."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

V1TaskId = Literal[
    "upscale",
    "denoise",
    "deblur",
    "colorize",
    "erase",
    "background",
    "face_restore",
    "embed",
]


class V1HealthOut(BaseModel):
    status: Literal["ok"] = "ok"
    api: Literal["v1"] = "v1"


class V1ServerInfo(BaseModel):
    name: str = "SIQE"
    version: str
    api_versions: list[str] = ["v1"]
    instance_id: str


class V1DeviceInfo(BaseModel):
    id: str
    kind: Literal["gpu", "cpu"]
    name: str
    vram_mb: int | None = None
    vram_free_mb: int | None = None
    cores: int | None = None
    ram_mb: int | None = None


class V1ModelInfo(BaseModel):
    id: str
    name: str
    version: str
    scale: int
    installed: bool
    devices: list[str]
    license: str
    source: str
    params: dict[str, Any] = Field(default_factory=dict)
    dims: int | None = None
    input_px: int | None = None


class V1TaskInfo(BaseModel):
    task: str
    inputs: list[str] = Field(default_factory=lambda: ["image"])
    models: list[V1ModelInfo]
    default_model: str | None = None


class V1PathRootInfo(BaseModel):
    id: str
    label: str
    read_only: bool = True


class V1InputModes(BaseModel):
    upload: bool = True
    path_roots: list[V1PathRootInfo] = Field(default_factory=list)


class V1LimitsOut(BaseModel):
    max_upload_mb: int
    max_input_megapixels: int
    max_output_megapixels: int
    max_active_jobs_per_key: int
    embed_batch_max: int = 64
    embed_max_side_px: int = 512


class V1CapabilitiesOut(BaseModel):
    server: V1ServerInfo
    devices: list[V1DeviceInfo]
    tasks: list[V1TaskInfo]
    analyze: list[str]
    input_modes: V1InputModes
    limits: V1LimitsOut
    events: dict[str, bool] = Field(default_factory=lambda: {"sse": True})
    retention: dict[str, int]


class V1InputOut(BaseModel):
    id: str
    width: int
    height: int
    format: str
    bytes: int
    expires_at: datetime


class V1PathRef(BaseModel):
    root: str
    rel: str


class V1InputRef(BaseModel):
    id: str | None = None
    path: V1PathRef | None = None


class V1OutputSpec(BaseModel):
    format: Literal["png", "jpeg", "webp", "avif", "tiff"] = "png"
    strip_metadata: bool = False


class V1ClientMeta(BaseModel):
    name: str | None = None
    version: str | None = None
    ref: str | None = None


class V1JobCreateIn(BaseModel):
    task: V1TaskId
    model: str = "auto"
    input: V1InputRef
    params: dict[str, Any] = Field(default_factory=dict)
    output: V1OutputSpec = Field(default_factory=V1OutputSpec)
    priority: Literal["interactive", "batch"] = "interactive"
    client: V1ClientMeta | None = None
    dry_run: bool = False


class V1PlanOut(BaseModel):
    output_width: int
    output_height: int
    output_megapixels: float
    device: str
    tiles: int
    estimated_seconds: float
    disk_bytes: int
    warnings: list[str] = Field(default_factory=list)


class V1OutputFileOut(BaseModel):
    name: str
    media_type: str
    bytes: int
    sha256: str
    width: int
    height: int
    href: str


class V1JobLinksOut(BaseModel):
    self: str
    events: str


class V1JobOut(BaseModel):
    id: str
    state: str
    task: str
    model: str
    progress: float = 0.0
    message: str = ""
    plan: V1PlanOut | None = None
    queue_position: int | None = None
    links: V1JobLinksOut
    outputs: list[V1OutputFileOut] = Field(default_factory=list)
    provenance: dict[str, Any] | None = None
    client: dict[str, Any] | None = None
    error: dict[str, Any] | None = None
    expires_at: datetime | None = None


class V1JobListOut(BaseModel):
    jobs: list[V1JobOut]


class V1TextEmbedIn(BaseModel):
    model: str = "clip-vit-b32"
    texts: list[str] = Field(min_length=1, max_length=64)
    normalize: bool = True
    encoding: Literal["f32", "f16-b64"] = "f32"


class V1EmbedItemOut(BaseModel):
    ref: str
    vector: list[float] | str | None = None
    error: dict[str, Any] | None = None


class V1EmbeddingsOut(BaseModel):
    model: str
    model_version: str
    dims: int
    encoding: Literal["f32", "f16-b64"]
    items: list[V1EmbedItemOut]


class V1EmbedModelOut(BaseModel):
    model: str
    model_version: str
    dims: int
    input_px: int
    text_bias: list[float]
    score_formula: str = "dot(image_vector, text_vector - text_bias)"


class V1TagScoreOut(BaseModel):
    tag: str
    score: float


class V1FaceOut(BaseModel):
    box: list[float]
    score: float
    landmarks: list[list[float]]


class V1AnalyzeItemOut(BaseModel):
    ref: str
    tags: list[V1TagScoreOut] = Field(default_factory=list)
    faces: list[V1FaceOut] = Field(default_factory=list)
    error: dict[str, Any] | None = None


class V1AnalyzeOut(BaseModel):
    items: list[V1AnalyzeItemOut]
