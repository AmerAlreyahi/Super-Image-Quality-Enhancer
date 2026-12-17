import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "@/lib/brand";
import { usePrefs } from "@/lib/prefs";

const mockCreateKey = vi.fn();
const mockUpdateKey = vi.fn();
const mockRevokeKey = vi.fn();
const mockUpdateAppSettings = vi.fn();
const mockRefreshUpdates = vi.fn();
const mockStartSelfTest = vi.fn();

vi.mock("@/lib/queries/settings", () => ({
  useAppSettings: () => ({
    data: {
      items: [
        {
          key: "ort_tensorrt",
          label: "ONNX TensorRT execution",
          description: "",
          section: "engine",
          kind: "boolean",
          value: false,
          default: false,
          needs_restart: true,
          pending_restart: false,
        },
      ],
      pending_restart: false,
    },
  }),
  useUpdateAppSettings: () => ({ isPending: false, mutate: mockUpdateAppSettings }),
  useApiKeys: () => ({
    data: [
      {
        id: "k-nyra",
        name: "Nyra library",
        prefix: "siqe_abc",
        scopes: ["run", "embed", "admin"],
        webhook_url: null,
        created_at: "2026-12-15T10:00:00Z",
        last_used_at: null,
        revoked_at: null,
      },
    ],
  }),
  useCreateApiKey: () => ({
    isPending: false,
    mutate: (
      input: string | { name: string; webhook_url?: string | null },
      opts?: { onSuccess?: (k: unknown) => void },
    ) => {
      const name = typeof input === "string" ? input : input.name;
      const webhook_url = typeof input === "string" ? null : (input.webhook_url ?? null);
      const created = {
        id: "k-new",
        name,
        prefix: "siqe_xyz",
        scopes: ["run", "embed", "admin"],
        webhook_url,
        created_at: "2026-12-16T10:00:00Z",
        last_used_at: null,
        revoked_at: null,
        secret: "siqe_xyz_secret_once",
      };
      mockCreateKey(input);
      opts?.onSuccess?.(created);
    },
  }),
  useUpdateApiKey: () => ({ isPending: false, mutate: mockUpdateKey }),
  useRevokeApiKey: () => ({ isPending: false, mutate: mockRevokeKey }),
  useSystem: () => ({
    data: {
      version: "0.4.2",
      environment: "local",
      legacy_workspaces: false,
      services: { database: true, temporal: false, events: true },
      api: {
        cpu: { logical_cores: 16, usable_cores: 16, load_percent: 12 },
        memory: { total_bytes: 32 * 1024 ** 3, available_bytes: 24 * 1024 ** 3, limited_by_container: false },
        disk: { path: "/data", total_bytes: 100 * 1024 ** 3, free_bytes: 40 * 1024 ** 3, free_ratio: 0.4 },
      },
      workers: [],
    },
  }),
  useUpdates: () => ({
    data: {
      current_version: "0.4.2",
      latest_version: "0.4.2",
      update_available: false,
      newer: [],
      current: null,
      checked_at: "2026-12-16T09:00:00Z",
      error: null,
      repo_url: "",
      releases_url: "",
    },
  }),
  useRefreshUpdates: () => ({ isPending: false, mutate: mockRefreshUpdates }),
  useStartSelfTest: () => ({
    isPending: false,
    isSuccess: false,
    isError: false,
    mutate: mockStartSelfTest,
  }),
}));

import { SettingsDialog } from "./SettingsDialog";

function renderDialog(props: { open: boolean; onClose: () => void }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SettingsDialog {...props} />
    </QueryClientProvider>,
  );
}

describe("SettingsDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePrefs.setState({
      theme: "dark",
      density: "roomy",
      settingsOpen: true,
      settingsCategory: "general",
    });
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.density;
  });

  afterEach(() => {
    cleanup();
  });

  it("focuses the search field on open and supports live search filtering", () => {
    renderDialog({ open: true, onClose: () => {} });

    const search = screen.getByRole("searchbox", { name: "Find a setting" });
    expect(search).toHaveFocus();

    fireEvent.change(search, { target: { value: "Theme" } });
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.queryByText("Behaviour")).not.toBeInTheDocument();
  });

  it("updates theme and density preferences immediately", () => {
    renderDialog({ open: true, onClose: () => {} });

    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(usePrefs.getState().theme).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");

    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(usePrefs.getState().density).toBe("compact");
    expect(document.documentElement.dataset.density).toBe("compact");
  });

  it("surfaces a restart button when a restart-required toggle changes", () => {
    renderDialog({ open: true, onClose: () => {} });

    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect(screen.queryByRole("button", { name: "Restart to apply" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "TensorRT for ONNX models" }));
    expect(screen.getByRole("button", { name: "Restart to apply" })).toBeInTheDocument();
    expect(mockUpdateAppSettings).toHaveBeenCalledWith({ ort_tensorrt: true });
  });

  it("wires Connected apps create/revoke and About self-test", async () => {
    renderDialog({ open: true, onClose: () => {} });

    fireEvent.click(screen.getByRole("button", { name: "Connected apps" }));
    expect(screen.getByText("Nyra library")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(mockRevokeKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Revoke key" }));
    expect(mockRevokeKey).toHaveBeenCalledWith(
      "k-nyra",
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.change(screen.getByLabelText("App name"), { target: { value: "CLI runner" } });
    fireEvent.click(screen.getByRole("button", { name: "Create key" }));

    await waitFor(() => {
      expect(mockCreateKey).toHaveBeenCalledWith("CLI runner");
      expect(screen.getByText("siqe_xyz_secret_once")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "About" }));
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(mockStartSelfTest).toHaveBeenCalledTimes(1);
  });

  it("renders the centred About view with brand, developer pill, capabilities, and privacy line", () => {
    usePrefs.setState({ settingsCategory: "about" });
    renderDialog({ open: true, onClose: () => {} });

    expect(screen.getByText(BRAND.name)).toBeInTheDocument();
    expect(screen.getByText(BRAND.developer.name)).toBeInTheDocument();
    expect(screen.getByText(BRAND.developer.role)).toBeInTheDocument();
    expect(screen.getByText("Version 0.4.2")).toBeInTheDocument();
    expect(screen.getByText("Up to date")).toBeInTheDocument();
    expect(screen.getByText("Enhance")).toBeInTheDocument();
    expect(screen.getByText("Flows")).toBeInTheDocument();
    expect(screen.getByText("Forge")).toBeInTheDocument();
    expect(screen.getByText("Any app")).toBeInTheDocument();
    expect(screen.getByText(BRAND.privacyLine)).toBeInTheDocument();
  });

  it("calls onClose when Escape is pressed", () => {
    const onClose = vi.fn();
    renderDialog({ open: true, onClose });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
