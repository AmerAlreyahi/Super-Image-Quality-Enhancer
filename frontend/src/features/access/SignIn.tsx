import { type FormEvent, useState } from "react";
import { errorMessage } from "@/lib/api/client";
import { BRAND } from "@/lib/brand";
import { useSignIn } from "@/lib/queries/auth";
import { BrandMark, Button, Icon, Panel, Tag, TextField } from "@/ui";

const KEY_CREATE_COMMAND = 'docker compose exec api siqe keys create "my browser"';

/** Shown instead of the app when it asks for an API key (SIQE_API_AUTH=keys) and this browser has none. */
export function SignIn() {
  const [key, setKey] = useState("");
  const [copied, setCopied] = useState(false);
  const signIn = useSignIn();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (key.trim()) signIn.mutate(key.trim());
  };

  const problem = signIn.error ? errorMessage(signIn.error) : null;

  return (
    <main className="h-dvh w-full overflow-hidden grid place-items-center p-4 bg-bg">
      <Panel as="div" className="w-[min(28rem,100%)]" scrollable={false}>
        <form onSubmit={submit} className="grid gap-4 p-1" aria-labelledby="signin-title">
          <div className="flex items-center gap-3">
            <span className="grid place-items-center size-11 rounded-[var(--radius-tile)] bg-sunk border border-line-2 shrink-0">
              <BrandMark size={28} strokeWidth={1.4} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 id="signin-title" className="m-0 font-serif text-2xl font-normal text-fg">
                  Sign in to {BRAND.name}
                </h1>
                <Tag tone="neutral">{BRAND.apiVersion}</Tag>
              </div>
              <p className="m-0 mt-0.5 text-xs text-fg-2">This server asks for an API key.</p>
            </div>
          </div>

          <TextField
            label="API key"
            type="password"
            mono
            variant="sunk"
            autoComplete="current-password"
            placeholder="siqe_…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            error={problem?.message}
            help={problem?.fix}
            autoFocus
          />

          <Button
            variant="primary"
            type="submit"
            icon={<Icon name="access" size={14} />}
            loading={signIn.isPending}
            disabled={!key.trim()}
          >
            Sign in
          </Button>

          <div className="grid gap-2 border-t border-line pt-3 text-xs text-fg-2">
            <span className="flex items-center gap-1.5">
              <Icon name="access" size={13} />
              No key yet? Create one where {BRAND.name} runs:
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-[var(--radius-nav)] border border-line bg-sunk font-mono text-xs text-fg">
                {KEY_CREATE_COMMAND}
              </code>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard?.writeText(KEY_CREATE_COMMAND);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        </form>
      </Panel>
    </main>
  );
}
