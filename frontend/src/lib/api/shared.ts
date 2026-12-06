import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Job, unwrap } from "./client";
import { keys } from "./keys";
import { useFallbackInterval } from "./queries";

export function useCatalog() {
  return useQuery({
    queryKey: keys.catalog,
    queryFn: async () => unwrap(await api.GET("/api/ops")),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useJob(id: string | null | undefined) {
  const refetchInterval = useFallbackInterval(false, 2_000);
  const client = useQueryClient();
  return useQuery({
    queryKey: keys.job(id ?? ""),
    queryFn: async () =>
      unwrap(await api.GET("/api/jobs/{job_id}", { params: { path: { job_id: id ?? "" } } })),
    enabled: Boolean(id),
    initialData: () => client.getQueryData<Job[]>(keys.jobs)?.find((j) => j.id === id),
    refetchInterval,
  });
}
