"use client";
import { useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

// A native attachment download avoids holding a second copy of the JSON in
// browser memory. Only an error response navigates the target frame.
export function DownloadBackup({sheet, limit}: {
  sheet: { id: number; isBlueprint: boolean };
  limit: number;
}) {
  const [error,setError] = useState("");
  const type = sheet.isBlueprint ? "blueprint" : "character";
  const target = "backup-" + sheet.id;
  return (
    <form method="post" action={`/api/export?id=${sheet.id}&type=${type}`}
      target={target} onSubmit={()=>setError("")} className="grid gap-2">
      <p className="text-xs text-muted-foreground">
        Check the downloaded file size. Backups larger than {limit / 1000000} MB
        cannot be restored on this site. Keep the original sheet until you verify the backup.
      </p>
      <Button type="submit" variant="outline">Download JSON</Button>
      <iframe hidden name={target} title="Backup response" onLoad={event=>{
        const text = event.currentTarget.contentDocument?.body?.textContent;
        if (text) setError(text.slice(0,200));
      }} />
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </form>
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
  const router = useRouter();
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
          if (!file.size) {
            setError("Choose a non-empty JSON backup.");
            return;
          }
          setError("");
          setPending(true);
          try {
            const type = blueprint ? "blueprint" : "character";
            const response = await fetch("/api/restore?type=" + type, {
              method: "POST", headers: { "Content-Type": "application/json" }, body: file,
            });
            const result = await response.json();
            if (response.ok && Number.isSafeInteger(result.id))
              router.push("/" + type + "s/" + result.id);
            else setError(result.error ?? "Unable to restore this backup.");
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
