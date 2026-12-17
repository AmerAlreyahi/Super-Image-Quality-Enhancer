import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ApiKey, type AppSettingsView, api, unwrap, unwrapEmpty } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { useRefreshUpdates, useStartSelfTest, useSystem, useUpdates } from "@/lib/api/queries";

export { useRefreshUpdates, useStartSelfTest, useSystem, useUpdates };

export type CreateApiKeyInput = string | { name: string; scopes?: string[]; webhook_url?: string | null };

export interface UpdateApiKeyInput {
  id: string;
  name?: string;
  scopes?: string[];
  webhook_url?: string | null;
}

/** Fetches persisted runtime/engine application settings. */
export function useAppSettings() {
  return useQuery({
    queryKey: keys.appSettings,
    queryFn: async () => unwrap(await api.GET("/api/settings")),
  });
}

/** Updates one or more runtime/engine settings and refreshes cached settings state. */
export function useUpdateAppSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (values: Record<string, number | boolean>) =>
      unwrap(await api.PATCH("/api/settings", { body: { values } })),
    onSuccess: (updated: AppSettingsView) => client.setQueryData(keys.appSettings, updated),
  });
}

/** Fetches configured API keys for connected apps. */
export function useApiKeys() {
  return useQuery({
    queryKey: keys.apiKeys,
    queryFn: async () => unwrap(await api.GET("/api/keys")),
  });
}

/** Creates a new API key and prepends it to the cached list. */
export function useCreateApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateApiKeyInput) => {
      const body =
        typeof input === "string"
          ? { name: input }
          : { name: input.name, scopes: input.scopes, webhook_url: input.webhook_url };
      return unwrap(await api.POST("/api/keys", { body }));
    },
    onSuccess: (created) => client.setQueryData<ApiKey[]>(keys.apiKeys, (list) => [created, ...(list ?? [])]),
  });
}

/** Updates an API key's name, scopes or finish webhook URL. */
export function useUpdateApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: UpdateApiKeyInput) =>
      unwrap(await api.PATCH("/api/keys/{key_id}", { params: { path: { key_id: id } }, body })),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.apiKeys }),
  });
}

/** Revokes an API key by id and invalidates the keys query. */
export function useRevokeApiKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrapEmpty(await api.DELETE("/api/keys/{key_id}", { params: { path: { key_id: id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.apiKeys }),
  });
}
