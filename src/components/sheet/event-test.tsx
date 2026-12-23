import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { EventInputs } from "./event-inputs";

export type Preview = {
  id: number;
  name: string;
  source: string;
  draft?: boolean;
};
type Result = { error: string; logs: string[] };
export type Tester = (
  id: number,
  eventId: number,
  form: FormData,
) => Promise<Result>;

export function EventTest({
  sheetId,
  preview,
  run,
  close,
}: {
  sheetId: number;
  preview: Preview;
  run: Tester;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (!open && !busy && details.reason === "close-press") close();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        showCloseButton={!busy}
      >
        <DialogTitle>Test {preview.name}</DialogTitle>
        <DialogDescription>
          Changes from this test will be discarded.
        </DialogDescription>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            if (preview.draft) form.set("draft", preview.source);
            setBusy(true);
            setResult(undefined);
            try {
              setResult(await run(sheetId, preview.id, form));
            } catch (error) {
              unstable_rethrow(error);
              setResult({ error: "Unable to test the event.", logs: [] });
            } finally {
              setBusy(false);
            }
          }}
        >
          <EventInputs source={preview.source} test />
          {result && (
            <div
              role="status"
              className="space-y-2 whitespace-pre-wrap wrap-anywhere"
            >
              {result.error ? (
                <p className="text-destructive">{result.error}</p>
              ) : (
                <p className="text-emerald-300">
                  The event ran with no errors.
                </p>
              )}
              {result.logs.map((log, i) => (
                <p key={i} className="text-white">
                  {log}
                </p>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              {result ? "Done" : "Cancel"}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Testing…" : "Test"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
