import { useEffect, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { destinations, parents, transfer } from "@/lib/sheet/transfer-actions";
import type { Migration } from "@/lib/sheet/transfer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field, control } from "./editor";

export function MigrationDialog({
  source,
  cancel,
  done,
}: {
  source: Omit<Migration, "to" | "operation" | "parent">;
  cancel: () => void;
  done: () => void;
}) {
  const [choices, setChoices] = useState<
    Awaited<ReturnType<typeof destinations>>
  >([]);
  const [to, setTo] = useState(source.from);
  const [options, setOptions] =
    useState<Awaited<ReturnType<typeof parents>>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string[]>();
  const category = source.kind === "Category",
    section = source.kind === "Section";
  useEffect(() => {
    let active = true;
    destinations()
      .then((rows) => {
        if (active) setChoices(rows);
      })
      .catch((e) => {
        unstable_rethrow(e);
        if (active) setError("Unable to load characters.");
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (category) return;
    let active = true;
    parents(to)
      .then((data) => {
        if (active) {
          setOptions(data);
          if (!data) setError("Destination unavailable.");
        }
      })
      .catch((e) => {
        unstable_rethrow(e);
        if (active) setError("Unable to load destination.");
      });
    return () => {
      active = false;
    };
  }, [to, category]);
  const containers = section ? options?.categories : options?.sections;
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (!open && !busy && details.reason === "close-press")
          (result ? done : cancel)();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogTitle>Migrate {source.kind}</DialogTitle>
        <DialogDescription>
          Migration uses the saved version, including everything inside it.
          Moving removes it from the original location.
        </DialogDescription>
        {result ? (
          <>
            <p>Migration complete.</p>
            {result.length > 0 && (
              <p className="wrap-anywhere">
                Review script references for renamed identifiers:{" "}
                {result.join(", ")}
              </p>
            )}
            <Button onClick={done}>Done</Button>
          </>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const fields = new FormData(e.currentTarget);
              setBusy(true);
              setError("");
              try {
                const response = await transfer({
                  ...source,
                  to,
                  parent: Number(fields.get("parent")),
                  operation: fields.get("move") ? "move" : "copy",
                });
                if (response.renamed) setResult(response.renamed);
                else setError(response.error);
              } catch (e) {
                unstable_rethrow(e);
                setError(
                  "Unable to confirm migration. Check the destination before retrying.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Target character">
              <select
                className={control}
                value={to}
                onChange={(e) => {
                  setTo(Number(e.target.value));
                  setOptions(null);
                  setError("");
                }}
              >
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.id === source.from ? " (current)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            {!category && (
              <Field label={section ? "Category" : "Section"}>
                <select className={control} key={to} name="parent" required>
                  {!containers?.length && (
                    <option value="">
                      {options ? "No destinations available" : "Loading…"}
                    </option>
                  )}
                  {containers?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" name="move" />
              Move instead of copying
            </label>
            <p className="text-sm text-muted-foreground">
              Copies with duplicate names or identifiers get a suffix. Script
              references stay unchanged.
            </p>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={cancel}
              >
                Cancel
              </Button>
              <Button
                disabled={
                  busy ||
                  !choices.some((c) => c.id === to) ||
                  (!category && !containers?.length)
                }
                type="submit"
              >
                Confirm
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
