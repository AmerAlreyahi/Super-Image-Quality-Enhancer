import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type Job = components["schemas"]["JobOut"];
export type JobEvent = components["schemas"]["JobEventOut"];
export type JobState = Job["state"];
export type SystemStatus = components["schemas"]["SystemOut"];
export type AppSettingsView = components["schemas"]["SettingsOut"];
export type AppSettingItem = components["schemas"]["SettingItemOut"];
export type Worker = components["schemas"]["WorkerOut"];
export type UpdateStatus = components["schemas"]["UpdateStatusOut"];
export type Release = components["schemas"]["ReleaseOut"];
export type Asset = components["schemas"]["AssetOut"];
export type Upload = components["schemas"]["UploadOut"];
export type Catalog = components["schemas"]["CatalogOut"];
export type OpSpec = components["schemas"]["OpOut"];
export type OpParam = components["schemas"]["OpParamOut"];
export type OutputFormat = components["schemas"]["OutputFormatOut"];
export type Model = components["schemas"]["ModelOut"];
export type ModelImport = components["schemas"]["ModelImportOut"];
export type ModelTask = Model["task"];
export type AiPlan = components["schemas"]["AiPlanOut"];
export type AiRunRequest = components["schemas"]["AiRunIn"];
export type AuthStatus = components["schemas"]["AuthStatusOut"];
export type ApiKey = components["schemas"]["ApiKeyOut"];
export type ApiKeyCreated = components["schemas"]["ApiKeyCreatedOut"];
export type FlowNodeType = components["schemas"]["FlowNodeTypeOut"];
export type FlowParam = FlowNodeType["params"][number];
export type FlowDocument = components["schemas"]["FlowDocumentIO"];
export type FlowNode = components["schemas"]["FlowNodeIO"];
export type FlowEdge = components["schemas"]["FlowEdgeIO"];
export type Flow = components["schemas"]["FlowOut"];
export type FlowProblem = Flow["problems"][number];
export type Recipe = components["schemas"]["RecipeOut"];
export type FlowRun = components["schemas"]["FlowRunOut"];
export type FlowRunItem = components["schemas"]["FlowRunItemOut"];
export type FlowRunDetail = components["schemas"]["FlowRunDetailOut"];
export type FlowRunRequest = components["schemas"]["FlowRunIn"];
export type ForgeBlockType = components["schemas"]["ForgeBlockTypeOut"];
export type ForgeParam = ForgeBlockType["params"][number];
export type ForgeTemplate = components["schemas"]["ForgeTemplateOut"];
export type ForgeGraph = components["schemas"]["ForgeGraph"];
export type ForgeBlock = components["schemas"]["ForgeBlock"];
export type ForgeLink = components["schemas"]["ForgeLink"];
export type ForgeAnalysis = components["schemas"]["ForgeAnalysis"];
export type ForgeProblem = components["schemas"]["ForgeProblem"];
export type ForgeFix = components["schemas"]["ForgeFix"];
export type ForgeShape = components["schemas"]["ForgeShape"];
export type ForgeStats = components["schemas"]["ForgeStats"];
export type ForgeProject = components["schemas"]["ForgeProjectOut"];
export type ForgeDataset = components["schemas"]["ForgeDatasetOut"];
export type ForgeDatasetRequest = components["schemas"]["ForgeDatasetIn"];
export type ForgeImageSource = components["schemas"]["ForgeImageSourceIn"];
export type ForgeZipUpload = components["schemas"]["ForgeZipUploadOut"];
export type Degradation = components["schemas"]["Degradation"];
export type DatasetSettings = components["schemas"]["DatasetSettings"];
export type TrainSettings = components["schemas"]["TrainSettings"];
export type ForgeRun = components["schemas"]["ForgeRunOut"];
export type ForgeMetric = components["schemas"]["ForgeMetricOut"];
export type ForgeRunDetail = components["schemas"]["ForgeRunDetailOut"];

/** RFC 9457 problem details returned by every failing endpoint. */
export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  fix?: string;
}

export class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title ?? "Request failed");
    this.name = "ApiError";
    this.problem = problem;
  }
}

let apiBaseUrl = "";
let apiKeyToken: string | null = null;

/** Point API requests at a desktop built-in or remote server, with an optional Bearer key. */
export function setApiConnection(baseUrl: string, apiKey?: string | null): void {
  apiBaseUrl = baseUrl.replace(/\/+$/, "");
  apiKeyToken = apiKey?.trim() ? apiKey.trim() : null;
}

export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

export function getApiHeaders(): Record<string, string> {
  return apiKeyToken ? { Authorization: `Bearer ${apiKeyToken}` } : {};
}

export function resolveApiUrl(path: string): string {
  if (!apiBaseUrl || /^https?:\/\//i.test(path)) return path;
  return `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

const apiFetch = (input: Request): Promise<Response> => {
  if (!apiBaseUrl && !apiKeyToken) {
    return globalThis.fetch(input);
  }
  const headers = new Headers(input.headers);
  if (apiKeyToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${apiKeyToken}`);
  }
  if (!apiBaseUrl) {
    return globalThis.fetch(input, { headers });
  }
  let targetUrl = input.url;
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost";
    const parsed = new URL(input.url, origin);
    if (parsed.origin === origin && parsed.pathname.startsWith("/")) {
      targetUrl = `${apiBaseUrl}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    targetUrl = resolveApiUrl(input.url);
  }
  return globalThis.fetch(new Request(targetUrl, input), { headers });
};

export const api = createClient<paths>({ baseUrl: "", fetch: apiFetch });

/** Unwrap an openapi-fetch result, turning problem+json bodies into ApiError. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error !== undefined || result.data === undefined) {
    const body = (result.error ?? {}) as Problem;
    throw new ApiError({
      status: result.response.status,
      title: body.title ?? result.response.statusText,
      detail: body.detail ?? `The server answered ${result.response.status}.`,
      code: body.code ?? `http.${result.response.status}`,
      fix: body.fix,
    });
  }
  return result.data;
}

/** Like unwrap, for endpoints that answer 204 No Content. */
export function unwrapEmpty(result: { error?: unknown; response: Response }): void {
  if (result.response.ok && result.error === undefined) return;
  unwrap({ ...result, data: undefined });
}

export function errorMessage(error: unknown): { message: string; fix?: string } {
  if (error instanceof ApiError) return { message: error.message, fix: error.problem.fix };
  if (error instanceof TypeError) {
    return { message: "Can't reach the SIQE Studio API.", fix: "Check that the api container is running." };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}
