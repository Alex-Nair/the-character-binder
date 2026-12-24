"use client";
import { useState, type SubmitEvent } from "react";
import { unstable_rethrow } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export function Verification({
  email,
  verify,
  cancel,
}: {
  email: string;
  verify: (code: string) => Promise<{ code?: string }>;
  cancel?: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const code = String(new FormData(form).get("code"));
    form.reset();
    setPending(true);
    try {
      const result = await verify(code);
      setError(result.code ?? "");
    } catch (e) {
      unstable_rethrow(e);
      setError("Could not verify the code. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <p className="wrap-anywhere">
        If {email} is available, we’ve sent a six-digit code there. Enter it
        within 10 minutes.
      </p>
      <label className="block">
        Verification code
        <Input
          className="mt-2 h-11 tracking-widest"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
          maxLength={6}
          readOnly={pending}
          aria-invalid={!!error}
          onChange={() => setError("")}
        />
      </label>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {cancel && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={cancel}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={pending}>
          Verify email
        </Button>
      </div>
    </form>
  );
}
