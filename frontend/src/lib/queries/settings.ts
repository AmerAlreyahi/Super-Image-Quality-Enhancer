import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ApiKey, api, unwrap, unwrapEmpty } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { useRefreshUpdates, useStartSelfTest, useSystem, useUpdates } from "@/lib/api/queries";

export { useRefreshUpdates, useStartSelfTest, useSystem, useUpdates };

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
    mutationFn: async (name: string) => unwrap(await api.POST("/api/keys", { body: { name } })),
    onSuccess: (created) => client.setQueryData<ApiKey[]>(keys.apiKeys, (list) => [created, ...(list ?? [])]),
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
