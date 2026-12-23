"use client";
import { useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import { downloadBackup, loadBackup } from "@/lib/sheet/backup-actions";
import { backupLimit } from "@/lib/sheet/backup-limit";

export function DownloadBackup({
  sheet,
}: {
  sheet: { name: string; id: number; isBlueprint: boolean };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await downloadBackup(sheet.id, sheet.isBlueprint);
            if (!result.json) {
              setError(result.error ?? "Download failed.");
              return;
            }
            const url = URL.createObjectURL(
              new Blob([result.json], { type: "application/json" }),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download =
              sheet.name.replace(/[^\p{L}\p{N} _-]/gu, "_").slice(0, 100) +
              (sheet.isBlueprint ? ".blueprint" : ".character") +
              ".json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          } catch (e) {
            unstable_rethrow(e);
            setError("Unable to download this sheet.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Preparing…" : "Download JSON"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

export function LoadBackup({
  blueprint,
  disabled,
  setPending,
}: {
  blueprint: boolean;
  disabled: boolean;
  setPending: (value: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  return (
    <div>
      <input
        type="file"
        ref={ref}
        hidden
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!file.size || file.size > backupLimit) {
            setError("Choose a non-empty JSON backup up to 960 KiB.");
            return;
          }
          setError("");
          setPending(true);
          try {
            const form = new FormData();
            form.set("backup", file);
            setError(await loadBackup(blueprint, form));
          } catch (e) {
            unstable_rethrow(e);
            setError("Unable to restore this backup.");
          } finally {
            setPending(false);
          }
        }}
      />
      <Button
        variant="outline"
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
      >
        Load JSON
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        Restore a new {blueprint ? "blueprint" : "character"} from a trusted
        backup. This includes scripts and external image URLs.
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
