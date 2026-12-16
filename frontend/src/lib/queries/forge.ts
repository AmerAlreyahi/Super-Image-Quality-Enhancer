import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  api,
  type Degradation,
  type ForgeDataset,
  type ForgeDatasetRequest,
  type ForgeGraph,
  type ForgeProject,
  type ForgeRun,
  type ForgeRunDetail,
  type ForgeZipUpload,
  type Job,
  type Problem,
  type TrainSettings,
  unwrap,
  unwrapEmpty,
} from "@/lib/api/client";
import { keys, removeById, upsertById, upsertJob } from "@/lib/api/keys";
import type { paths } from "@/lib/api/schema";
import { useEventsStore } from "@/lib/events";

const ZIP_UPLOAD_PATH = "/api/forge/datasets/upload-zip" satisfies keyof paths;

/** Uploads a zip archive of training images for a Forge dataset. */
export async function uploadDatasetZip(file: File): Promise<ForgeZipUpload> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(ZIP_UPLOAD_PATH, { method: "POST", body: form });
  if (!response.ok) {
    let body: Problem = {};
    try {
      body = (await response.json()) as Problem;
    } catch {
      body = {};
    }
    throw new ApiError({
      status: response.status,
      title: body.title ?? response.statusText,
      detail: body.detail ?? `The server answered ${response.status}.`,
      code: body.code ?? `http.${response.status}`,
      fix: body.fix,
    });
  }
  return (await response.json()) as ForgeZipUpload;
}

function useFallback(ms: number): number | false {
  return useEventsStore((s) => s.status === "open") ? false : ms;
}

/** Fetches the Forge block catalog. */
export function useForgeCatalog() {
  return useQuery({
    queryKey: keys.forgeCatalog,
    queryFn: async () => unwrap(await api.GET("/api/forge/catalog")),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Fetches starter Forge architecture templates. */
export function useForgeTemplates() {
  return useQuery({
    queryKey: keys.forgeTemplates,
    queryFn: async () => unwrap(await api.GET("/api/forge/templates")),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Fetches saved Forge model designer projects. */
export function useForgeProjects() {
  const refetchInterval = useFallback(15_000);
  return useQuery({
    queryKey: keys.forgeProjects,
    queryFn: async () => unwrap(await api.GET("/api/forge/projects")),
    refetchInterval,
  });
}

/** Validates shapes, problems, and parameter/VRAM costs for a Forge graph. */
export function useForgeCheck(graph: ForgeGraph | null) {
  const key = graph ? JSON.stringify(graph) : "";
  return useQuery({
    queryKey: keys.forgeCheck(key),
    enabled: graph !== null,
    queryFn: async () => unwrap(await api.POST("/api/forge/check", { body: { graph: graph as ForgeGraph } })),
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30_000,
  });
}

/** Creates a new Forge model project. */
export function useCreateForgeProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string; template?: string | null; description?: string }) =>
      unwrap(await api.POST("/api/forge/projects", { body: { description: "", ...body } })),
    onSuccess: (project) =>
      client.setQueryData<ForgeProject[]>(keys.forgeProjects, (list) => upsertById(list, project)),
  });
}

/** Updates an existing Forge model project and invalidates generated code. */
export function useUpdateForgeProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      description?: string;
      graph?: ForgeGraph;
    }) =>
      unwrap(
        await api.PUT("/api/forge/projects/{project_id}", { params: { path: { project_id: id } }, body }),
      ),
    onSuccess: (project) => {
      client.setQueryData<ForgeProject[]>(keys.forgeProjects, (list) =>
        list?.map((p) => (p.id === project.id ? project : p)),
      );
      void client.invalidateQueries({ queryKey: keys.forgeCode(project.id) });
    },
  });
}

/** Duplicates a Forge model project. */
export function useDuplicateForgeProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST("/api/forge/projects/{project_id}/duplicate", {
          params: { path: { project_id: id } },
        }),
      ),
    onSuccess: (project) =>
      client.setQueryData<ForgeProject[]>(keys.forgeProjects, (list) => upsertById(list, project)),
  });
}

/** Deletes a Forge model project. */
export function useDeleteForgeProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrapEmpty(
        await api.DELETE("/api/forge/projects/{project_id}", { params: { path: { project_id: id } } }),
      ),
    onSuccess: (_, id) =>
      client.setQueryData<ForgeProject[]>(keys.forgeProjects, (list) => removeById(list, id)),
  });
}

/** Fetches generated PyTorch module code for a Forge project. */
export function useForgeProjectCode(projectId: string | undefined, version: string) {
  return useQuery({
    queryKey: [...keys.forgeCode(projectId ?? "none"), version],
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/forge/projects/{project_id}/code", {
          params: { path: { project_id: projectId as string } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

/** Fetches Forge datasets. */
export function useForgeDatasets() {
  const refetchInterval = useFallback(5_000);
  return useQuery({
    queryKey: keys.forgeDatasets,
    queryFn: async () => unwrap(await api.GET("/api/forge/datasets")),
    refetchInterval,
  });
}

function storeDataset(client: ReturnType<typeof useQueryClient>, dataset: ForgeDataset) {
  client.setQueryData<ForgeDataset[]>(keys.forgeDatasets, (list) => upsertById(list, dataset));
}

/** Creates a new Forge dataset. */
export function useCreateForgeDataset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: ForgeDatasetRequest) => unwrap(await api.POST("/api/forge/datasets", { body })),
    onSuccess: (dataset) => storeDataset(client, dataset),
  });
}

/** Updates a dataset's synthetic degradation settings. */
export function useSetDatasetDegradation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, degradation }: { id: string; degradation: Degradation }) =>
      unwrap(
        await api.PUT("/api/forge/datasets/{dataset_id}/degradation", {
          params: { path: { dataset_id: id } },
          body: { degradation },
        }),
      ),
    onSuccess: (dataset) => storeDataset(client, dataset),
  });
}

/** Rebuilds crops and shards for a Forge dataset. */
export function useRebuildForgeDataset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST("/api/forge/datasets/{dataset_id}/rebuild", { params: { path: { dataset_id: id } } }),
      ),
    onSuccess: (dataset) => storeDataset(client, dataset),
  });
}

/** Deletes a Forge dataset. */
export function useDeleteForgeDataset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrapEmpty(
        await api.DELETE("/api/forge/datasets/{dataset_id}", { params: { path: { dataset_id: id } } }),
      ),
    onSuccess: (_, id) =>
      client.setQueryData<ForgeDataset[]>(keys.forgeDatasets, (list) => removeById(list, id)),
  });
}

/** Fetches a clean/damaged crop preview pair object URL for a dataset. */
export function useForgeDatasetPreview(dataset: ForgeDataset | undefined, scale: number, seed: number) {
  const version = dataset ? JSON.stringify(dataset.degradation) + dataset.updated_at : "";
  return useQuery({
    queryKey: keys.forgePreview(dataset?.id ?? "none", scale, seed, version),
    enabled: dataset?.state === "succeeded",
    queryFn: async () => {
      const result = await api.GET("/api/forge/datasets/{dataset_id}/preview", {
        params: { path: { dataset_id: (dataset as ForgeDataset).id }, query: { scale, seed } },
        parseAs: "blob",
      });
      return URL.createObjectURL(unwrap(result) as Blob);
    },
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 60_000,
  });
}

/** Fetches Forge training runs. */
export function useForgeRuns() {
  const refetchInterval = useFallback(5_000);
  return useQuery({
    queryKey: keys.forgeRuns,
    queryFn: async () => unwrap(await api.GET("/api/forge/runs", { params: { query: { limit: 200 } } })),
    refetchInterval,
  });
}

/** Fetches a single Forge training run detail including loss/PSNR metrics. */
export function useForgeRun(runId: string | undefined) {
  const live = useEventsStore((s) => s.status === "open");
  return useQuery({
    queryKey: keys.forgeRun(runId ?? "none"),
    enabled: Boolean(runId),
    queryFn: async () =>
      unwrap(await api.GET("/api/forge/runs/{run_id}", { params: { path: { run_id: runId as string } } })),
    refetchInterval: (query) => {
      const state = query.state.data?.run.state;
      if (!live && (state === "queued" || state === "running")) return 3_000;
      return false;
    },
  });
}

function storeRun(client: ReturnType<typeof useQueryClient>, run: ForgeRun) {
  client.setQueryData<ForgeRun[]>(keys.forgeRuns, (list) => upsertById(list, run));
  client.setQueryData<ForgeRunDetail>(keys.forgeRun(run.id), (detail) =>
    detail ? { ...detail, run } : detail,
  );
}

/** Starts a new Forge training run for a project and dataset. */
export function useStartForgeTraining() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectId,
      datasetId,
      settings,
    }: {
      projectId: string;
      datasetId: string;
      settings: TrainSettings;
    }) =>
      unwrap(
        await api.POST("/api/forge/projects/{project_id}/runs", {
          params: { path: { project_id: projectId } },
          body: { dataset_id: datasetId, settings },
        }),
      ),
    onSuccess: (run) => {
      storeRun(client, run);
      void client.invalidateQueries({ queryKey: keys.forgeProjects });
    },
  });
}

/** Pauses, resumes, or stops a Forge training run. */
export function useForgeRunControl() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "pause" | "resume" | "stop" }) => {
      const params = { params: { path: { run_id: id } } };
      if (action === "pause") return unwrap(await api.POST("/api/forge/runs/{run_id}/pause", params));
      if (action === "resume") return unwrap(await api.POST("/api/forge/runs/{run_id}/resume", params));
      return unwrap(await api.POST("/api/forge/runs/{run_id}/stop", params));
    },
    onSuccess: (run) => storeRun(client, run),
  });
}

/** Deletes a Forge training run. */
export function useDeleteForgeRun() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrapEmpty(await api.DELETE("/api/forge/runs/{run_id}", { params: { path: { run_id: id } } })),
    onSuccess: (_, id) => client.setQueryData<ForgeRun[]>(keys.forgeRuns, (list) => removeById(list, id)),
  });
}

/** Publishes a trained Forge run to the local model catalog. */
export function usePublishForgeRun() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, summary }: { id: string; name: string; summary: string }) =>
      unwrap(
        await api.POST("/api/forge/runs/{run_id}/publish", {
          params: { path: { run_id: id } },
          body: { name, summary },
        }),
      ).job,
    onSuccess: (job: Job) => {
      client.setQueryData<Job[]>(keys.jobs, (list) => upsertJob(list, job));
      client.setQueryData(keys.job(job.id), job);
    },
  });
}

/** Exports a trained Forge checkpoint as ONNX. */
export function useExportForgeOnnx() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST("/api/forge/runs/{run_id}/onnx", { params: { path: { run_id: id } } })).job,
    onSuccess: (job: Job) => {
      client.setQueryData<Job[]>(keys.jobs, (list) => upsertJob(list, job));
      client.setQueryData(keys.job(job.id), job);
    },
  });
}

function saveBlob(blob: Blob, disposition: string, fallback: string): void {
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallback;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads the best safetensors weights from a Forge run. */
export async function downloadForgeWeights(run: ForgeRun): Promise<void> {
  const result = await api.GET("/api/forge/runs/{run_id}/weights", {
    params: { path: { run_id: run.id } },
    parseAs: "blob",
  });
  saveBlob(
    unwrap(result) as Blob,
    result.response.headers.get("content-disposition") ?? "",
    "weights.safetensors",
  );
}

/** Downloads the exported ONNX model from a Forge run. */
export async function downloadForgeOnnx(run: ForgeRun): Promise<void> {
  const result = await api.GET("/api/forge/runs/{run_id}/onnx", {
    params: { path: { run_id: run.id } },
    parseAs: "blob",
  });
  saveBlob(unwrap(result) as Blob, result.response.headers.get("content-disposition") ?? "", "model.onnx");
}
