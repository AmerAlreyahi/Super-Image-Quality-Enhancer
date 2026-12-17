"""Response models. These define the OpenAPI schema the frontend client is generated from."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from siqe.ai.inpaint import Mask
from siqe.forge.datasets import DatasetSettings
from siqe.forge.degrade import Degradation
from siqe.forge.graph import ForgeAnalysis, ForgeGraph
from siqe.forge.training import TrainSettings

JobStateName = Literal["queued", "running", "succeeded", "failed", "cancelled"]


class JobOut(BaseModel):
    id: str
    kind: str
    title: str
    state: JobStateName
    progress: float = Field(ge=0, le=1)
    message: str
    params: dict[str, Any]
    result: dict[str, Any] | None
    error: dict[str, Any] | None
    origin: str | None = None
    created_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None


class JobEventOut(BaseModel):
    id: int
    event: str
    detail: dict[str, Any]
    created_at: datetime


class WorkerOut(BaseModel):
    id: str
    kind: Literal["cpu", "gpu"]
    hostname: str
    version: str
    online: bool
    last_seen: datetime
    started_at: datetime
    info: dict[str, Any]


class ServicesOut(BaseModel):
    database: bool
    temporal: bool
    events: bool


class SystemOut(BaseModel):
    version: str
    environment: str
    legacy_workspaces: bool = True
    services: ServicesOut
    api: dict[str, Any]
    workers: list[WorkerOut]


class ReleaseOut(BaseModel):
    tag: str
    version: str
    name: str
    notes: str = Field(description="Release notes in GitHub-flavoured Markdown.")
    url: str
    published_at: datetime | None
    prerelease: bool


class UpdateStatusOut(BaseModel):
    current_version: str
    latest_version: str | None
    update_available: bool
    newer: list[ReleaseOut] = Field(description="Releases newer than the running version, newest first.")
    current: ReleaseOut | None = Field(description="Release notes for the running version, if published.")
    checked_at: datetime | None
    error: str | None
    repo_url: str
    releases_url: str


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    checks: dict[str, bool] = {}


AssetStatusName = Literal["processing", "ready", "failed"]


class AssetOut(BaseModel):
    id: str
    original_name: str
    format: str
    width: int = Field(description="Width after EXIF orientation.")
    height: int
    bit_depth: int
    has_alpha: bool
    size_bytes: int
    status: AssetStatusName
    error: dict[str, Any] | None
    exif: dict[str, Any]
    has_gps: bool
    preview_width: int | None
    preview_height: int | None
    created_at: datetime | None
    thumb_url: str | None
    preview_url: str | None
    dzi_url: str | None
    original_url: str
    parent_id: str | None = Field(default=None, description="The image this one was made from by an AI run.")
    derivation: dict[str, Any] | None = Field(default=None, description="How an AI result was made.")
    gps: list[float] | None = Field(default=None, description="Latitude and longitude, if recorded.")
    source: dict[str, Any] | None = Field(default=None, description="Where the file came from.")


class UploadOut(BaseModel):
    asset: AssetOut
    duplicate: bool = Field(description="True when this exact file is already stored.")
    job: JobOut | None


class OpParamOut(BaseModel):
    name: str
    label: str
    min: float
    max: float
    step: float
    default: float
    unit: str


class OpOut(BaseModel):
    id: str
    label: str
    group: Literal["light", "color", "detail", "effects"]
    description: str
    params: list[OpParamOut]


class OutputFormatOut(BaseModel):
    id: Literal["jpeg", "png", "webp", "avif", "tiff"]
    label: str
    extension: str
    max_side: int
    lossy: bool
    alpha: bool
    sixteen_bit: bool


class CatalogOut(BaseModel):
    ops: list[OpOut]
    formats: list[OutputFormatOut]
    max_input_megapixels: int
    max_upload_mb: int
    accepted_extensions: str


ModelStatusName = Literal["available", "downloading", "installed", "failed"]
ModelTask = Literal["upscale", "denoise", "deblur", "colorize", "erase", "background", "face", "embed"]


class ModelOut(BaseModel):
    id: str
    name: str
    task: ModelTask
    task_label: str
    arch: str
    scale: int
    summary: str
    license: str
    license_url: str
    homepage: str
    size_bytes: int
    channels: Literal["rgb", "y"]
    speed: Literal["fast", "balanced", "slow"]
    recommended: bool
    tags: list[str]
    status: ModelStatusName
    job_id: str | None
    bytes_done: int = 0
    bytes_total: int = 0
    error: dict[str, Any] | None
    installed_at: str | None
    runs: int
    calibrated: list[str] = Field(description="Devices this model has measured its memory use on.")
    source: Literal["catalog", "forge", "user"] = Field(
        default="catalog",
        description="forge: a model you trained and published from Forge. user: an ONNX file you added.",
    )
    benchmark: dict[str, Any] | None = Field(
        default=None, description="For Forge models: PSNR, SSIM and speed measured when it was published."
    )
    probe: dict[str, Any] | None = Field(
        default=None,
        description="For ONNX models you added: what the import measured (scale, channels, size step, "
        "output range, seconds per megapixel on this CPU).",
    )


class ModelInstallOut(BaseModel):
    model: ModelOut
    job: JobOut | None = Field(description="The download job; null when the model was already installed.")


class ModelImportOut(BaseModel):
    model_id: str = Field(description="The id the model will have once the check passes.")
    job: JobOut = Field(description="The job that checks the file and adds the model.")


class AiRunIn(BaseModel):
    asset_id: str
    model_id: str
    device: Literal["auto", "cpu"] = Field(
        default="auto", description="`cpu` forces the CPU even with a GPU."
    )
    restore_faces: bool = Field(
        default=False, description="After upscaling, restore faces with GFPGAN (it must be installed)."
    )
    mask: Mask | None = Field(
        default=None, description="For erase: brush strokes over what to remove, in image-relative units."
    )


class AiPlanOut(BaseModel):
    model_id: str
    task: ModelTask
    scale: int
    device: Literal["cuda", "cpu"]
    device_name: str
    input_width: int
    input_height: int
    output_width: int
    output_height: int
    output_megapixels: float
    bit_depth: int
    has_alpha: bool
    tile: int | None
    batch: int | None
    tiles: int
    calibrated: bool = Field(description="True when the tile size comes from memory measured on this GPU.")
    estimated_memory_bytes: float | None
    disk_bytes: int
    restore_faces: bool
    warnings: list[str]


class AiRunStartOut(BaseModel):
    job: JobOut
    plan: AiPlanOut


# -------------------------------------------------------------------------------- flows


class FlowChoiceOut(BaseModel):
    value: str
    label: str


class FlowParamOut(BaseModel):
    name: str
    label: str
    kind: Literal[
        "number",
        "integer",
        "choice",
        "text",
        "boolean",
        "model",
        "album",
        "rules",
        "adjustments",
        "color",
        "tags",
    ]
    default: Any = None
    min: float | None = None
    max: float | None = None
    step: float | None = None
    unit: str = ""
    choices: list[FlowChoiceOut] = Field(default_factory=list)
    help: str = ""
    optional: bool = False
    task: str | None = None


class FlowNodeTypeOut(BaseModel):
    type: str
    label: str
    category: Literal["input", "condition", "edit", "ai", "output"]
    category_label: str
    summary: str
    inputs: int
    outputs: list[str]
    queue: Literal["none", "cpu", "gpu"]
    ai: bool
    transforms: bool
    writes_library: bool
    params: list[FlowParamOut]


class FlowPositionIO(BaseModel):
    x: float = 0
    y: float = 0


class FlowNodeIO(BaseModel):
    id: str
    type: str
    params: dict[str, Any] = Field(default_factory=dict)
    position: FlowPositionIO = Field(default_factory=FlowPositionIO)
    label: str | None = None


class FlowEdgeIO(BaseModel):
    source: str
    target: str
    port: str = "out"


class FlowDocumentIO(BaseModel):
    version: Literal[1] = 1
    nodes: list[FlowNodeIO] = Field(default_factory=list)
    edges: list[FlowEdgeIO] = Field(default_factory=list)


class FlowProblemOut(BaseModel):
    node: str | None = None
    message: str


class RecipeOut(BaseModel):
    id: str
    name: str
    summary: str
    ai: bool
    document: FlowDocumentIO


class FlowRunSummaryOut(BaseModel):
    id: str
    state: JobStateName
    done: int
    failed: int
    total: int
    created_at: datetime | None


class FlowOut(BaseModel):
    id: str
    name: str
    description: str
    document: FlowDocumentIO
    watch_folder: str | None
    watch_enabled: bool
    recipe: str | None
    created_at: datetime | None
    updated_at: datetime | None
    problems: list[FlowProblemOut]
    ai: bool = Field(description="Whether any block runs an AI model.")
    last_run: FlowRunSummaryOut | None = None


class FlowIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    recipe: str | None = Field(default=None, description="Start from a recipe's document.")
    document: FlowDocumentIO | None = None


class FlowUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    document: FlowDocumentIO | None = None
    watch_folder: str | None = Field(default=None, max_length=300)
    watch_enabled: bool | None = None


class FlowFileIO(BaseModel):
    """A flow saved as a file (`.flow.json`), for sharing and for `siqe run`."""

    format: Literal["siqe-flow"] = "siqe-flow"
    version: Literal[1] = 1
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    document: FlowDocumentIO


class FlowSourceIn(BaseModel):
    kind: Literal["assets", "folder"] = "folder"
    asset_ids: list[str] = Field(default_factory=list, max_length=20_000)
    folder: str | None = None


class FlowRunIn(BaseModel):
    source: FlowSourceIn
    dry_run: bool = Field(default=False, description="Try it on the first images.")
    limit: int | None = Field(default=None, ge=1, le=20_000)


class FlowRunOut(BaseModel):
    id: str
    flow_id: str | None
    flow_name: str
    job_id: str | None
    kind: Literal["manual", "watch", "api"]
    dry_run: bool
    source: dict[str, Any] = Field(default_factory=dict)
    state: JobStateName
    total: int
    done: int
    failed: int
    skipped: int
    output_dir: str
    created_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None
    download_url: str | None


class FlowRunItemOut(BaseModel):
    id: str
    position: int
    asset_id: str | None
    name: str
    state: Literal["pending", "running", "done", "failed", "skipped"]
    steps: list[dict[str, Any]]
    outputs: list[dict[str, Any]]
    error: dict[str, Any] | None
    thumb_url: str | None
    started_at: datetime | None
    finished_at: datetime | None


class FlowRunDetailOut(BaseModel):
    run: FlowRunOut
    items: list[FlowRunItemOut]
    output_folder: str = Field(description="Where this run's files are on your computer.")


# ------------------------------------------------------------------------------ access


class AuthStatusOut(BaseModel):
    mode: Literal["off", "keys"]
    signed_in: bool = Field(description="True when this request carries a valid key, or keys are off.")
    key_name: str | None = None


class SignInIn(BaseModel):
    key: str = Field(min_length=1, max_length=200)


class ApiKeyOut(BaseModel):
    id: uuid.UUID
    name: str
    prefix: str = Field(description="The first characters of the key, to tell keys apart.")
    scopes: list[str] = Field(default_factory=lambda: ["run", "embed", "admin"])
    webhook_url: str | None = None
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


class ApiKeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    scopes: list[str] | None = None
    webhook_url: str | None = Field(default=None, max_length=500)


class ApiKeyPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    scopes: list[str] | None = None
    webhook_url: str | None = Field(default=None, max_length=500)


class ApiKeyCreatedOut(ApiKeyOut):
    secret: str = Field(description="The key itself. It is shown only this once.")


class SettingItemOut(BaseModel):
    key: str
    label: str
    description: str
    section: Literal["engine", "limits", "flows"]
    kind: Literal["integer", "number", "boolean"]
    value: int | float | bool
    default: int | float | bool
    min: float | None = None
    max: float | None = None
    unit: str | None = None
    needs_restart: bool = False
    pending_restart: bool = False


class SettingsOut(BaseModel):
    items: list[SettingItemOut]
    pending_restart: bool = False


class SettingsPatchIn(BaseModel):
    values: dict[str, int | float | bool] = Field(default_factory=dict)


# -------------------------------------------------------------------------------- forge


class ForgeChoiceOut(BaseModel):
    value: str
    label: str


class ForgeParamOut(BaseModel):
    name: str
    label: str
    kind: Literal["number", "integer", "choice"]
    default: Any = None
    min: float | None = None
    max: float | None = None
    step: float | None = None
    unit: str = ""
    choices: list[ForgeChoiceOut] = Field(default_factory=list)
    help: str = ""


class ForgeBlockTypeOut(BaseModel):
    type: str
    label: str
    category: Literal["io", "layers", "blocks", "merge", "resize"]
    category_label: str
    summary: str
    inputs: int = Field(description="0 for the input, 1 for most blocks, 2 for 'two or more'.")
    has_output: bool
    params: list[ForgeParamOut]


class ForgeTemplateOut(BaseModel):
    id: str
    name: str
    summary: str
    graph: ForgeGraph
    params: int
    scale: int | None


class ForgeCheckIn(BaseModel):
    graph: ForgeGraph


class ForgeProjectOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    template: str | None
    graph: ForgeGraph
    analysis: ForgeAnalysis
    runs: int
    best_psnr: float | None
    created_at: datetime
    updated_at: datetime


class ForgeProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    template: str | None = Field(default=None, description="Start from a template.")
    graph: ForgeGraph | None = None


class ForgeProjectUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    graph: ForgeGraph | None = None


class ForgeCodeOut(BaseModel):
    filename: str
    code: str


class ForgeImageSourceIn(BaseModel):
    kind: Literal["folder", "zip"] = "folder"
    folder: str | None = None
    zip_key: str | None = None


class ForgeZipUploadOut(BaseModel):
    zip_key: str
    images: int
    size_bytes: int


class ForgeDatasetIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    source: ForgeImageSourceIn
    settings: DatasetSettings = Field(default_factory=DatasetSettings)
    degradation: Degradation = Field(default_factory=Degradation)


class ForgeDegradationIn(BaseModel):
    degradation: Degradation


class ForgeDatasetOut(BaseModel):
    id: uuid.UUID
    name: str
    source: dict[str, Any]
    settings: DatasetSettings
    degradation: Degradation
    state: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    job_id: uuid.UUID | None
    images: int
    skipped: int
    train_crops: int
    val_crops: int
    size_bytes: int
    error: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime


class ForgeRunIn(BaseModel):
    dataset_id: uuid.UUID
    settings: TrainSettings = Field(default_factory=TrainSettings)


class ForgeRunOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID | None
    project_name: str
    dataset_id: uuid.UUID | None
    job_id: uuid.UUID | None
    scale: int
    color: Literal["rgb", "y"]
    settings: TrainSettings
    state: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    paused: bool
    step: int
    total_steps: int
    batch: int
    accumulate: int
    device: str
    last_loss: float | None
    best_psnr: float | None
    best_ssim: float | None
    best_step: int | None
    bicubic_psnr: float | None
    notes: list[str]
    error: dict[str, Any] | None
    model_id: str | None
    sample_url: str | None
    onnx: dict[str, Any] | None = Field(
        default=None,
        description="The last ONNX export of the best checkpoint: step, size, exporter and the largest "
        "difference from PyTorch measured after exporting; `url` downloads it.",
    )
    created_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None


class ForgeMetricOut(BaseModel):
    step: int
    kind: Literal["train", "val"]
    loss: float | None
    psnr: float | None
    ssim: float | None
    lr: float | None


class ForgeRunDetailOut(BaseModel):
    run: ForgeRunOut
    metrics: list[ForgeMetricOut]


class ForgePublishIn(BaseModel):
    name: str = Field(min_length=1, max_length=60, description="Shown in AI Lab; a version number is added.")
    summary: str = Field(default="", max_length=300)


class ForgeExportOut(BaseModel):
    job: JobOut


class ForgePublishOut(BaseModel):
    job: JobOut
