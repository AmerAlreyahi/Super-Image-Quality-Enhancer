import { useMutation, useQuery } from "@tanstack/react-query";
import { api, unwrap, unwrapEmpty } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

/** Fetches whether key-based auth is enabled and whether the current browser session is signed in. */
export function useAuthStatus() {
  return useQuery({
    queryKey: keys.auth,
    queryFn: async () => unwrap(await api.GET("/api/auth/status")),
    staleTime: 60_000,
    retry: 1,
  });
}

/** Signs in with an API key and reloads so SSE and cached queries pick up the session cookie. */
export function useSignIn() {
  return useMutation({
    mutationFn: async (key: string) => unwrap(await api.POST("/api/auth/session", { body: { key } })),
    onSuccess: () => window.location.reload(),
  });
}

/** Ends the current browser session and reloads. */
export function useSignOut() {
  return useMutation({
    mutationFn: async () => unwrapEmpty(await api.DELETE("/api/auth/session")),
    onSuccess: () => window.location.reload(),
  });
}
