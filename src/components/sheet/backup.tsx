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
  const archive = error.startsWith("ARCHIVE: ");
  return (
    <form method="post" action={`/api/export?id=${sheet.id}&type=${type}${archive ? "&archive=1" : ""}`}
      target={target} onSubmit={()=>{ if (!archive) setError(""); }} className="grid gap-2">
      <Button type="submit" variant="outline">{archive ? "Download offline archive" : "Download JSON"}</Button>
      <iframe hidden name={target} title="Backup response" onLoad={event=>{
        const text = event.currentTarget.contentDocument?.body?.textContent;
        if (text) setError(text.slice(0,200));
      }} />
      {error && <p role="alert" className="text-destructive">{archive ? error.slice(9) : error}</p>}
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
      <hr />
      <p className="mt-2 mb-2 text-xs text-muted-foreground">
       Alternatively, you can use a local JSON file to make a new {blueprint ? "blueprint" : "character"}, so long as said JSON file was downloaded from this website and remained unedited.
      </p>
      <Button
        variant="outline"
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
      >
        Load JSON
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
