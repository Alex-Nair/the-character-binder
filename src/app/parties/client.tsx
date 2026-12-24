"use client";
import { useState, useEffect } from "react";
import { unstable_rethrow } from "next/navigation";
import { Plus, Pencil, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Portrait, SheetList } from "@/components/sheet/library";
import { saveParty, type loadParties } from "./server";

type Props = Awaited<ReturnType<typeof loadParties>>;
type Party = Props["groups"][number];
type Character = Props["characters"]["owned"][number];
const titles = {
  create: "Add Party",
  edit: "Edit Party",
  add: "Add Character",
  remove: "Remove character?",
  warning: "Delete party?",
  delete: "Confirm party deletion",
};
type Prompt = {
  mode: keyof typeof titles;
  party?: Party;
  character?: Character;
};
function PartyFields({ party, error }: { party?: Party; error: string }) {
  const [image, setImage] = useState(party?.image ?? "");
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setPreview(image.trim()), 350);
    return () => clearTimeout(timer);
  }, [image]);
  return (
    <>
      <label className="block">
        Party name
        <Input
          className="mt-2 h-11"
          required
          name="name"
          defaultValue={party?.name}
          aria-invalid={!!error}
        />
      </label>
      <label className="block">
        Image URL (optional)
        <Input
          name="image"
          className="mt-2 h-11"
          value={image}
          onChange={(e) => setImage(e.target.value)}
        />
      </label>
      {preview && preview === image.trim() && (
        <>
          <Portrait
            key={preview}
            src={preview}
            preview
            onError={() => setFailed(preview)}
          />
          {failed === preview && (
            <p className="text-amber-300">
              Image unavailable. You can still save this party.
            </p>
          )}
        </>
      )}
    </>
  );
}
export default function Client({ groups, characters }: Props) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function open(next: Prompt | null) {
    setPrompt(next);
    setError("");
  }
  const { mode, party, character } = prompt ?? {};
  const excluded = new Set(party?.members);
  const choices = [
    ...characters.owned.map((c) => ({ id: c.id, label: c.name })),
    ...characters.shared.map((c) => ({
      id: c.id,
      label: c.name + " (made by: " + c.owner + ")",
    })),
  ].filter((c) => !excluded.has(c.id));
  const editing = mode === "create" || mode === "edit";
  return (
    <div className="space-y-8 px-5 pt-16 pb-28 sm:px-10 lg:px-16">
      <h1 className="text-3xl font-bold tracking-tight">Parties</h1>
      {!groups.length && (
        <p className="text-muted-foreground">
          Use Add Party to group your characters and those shared with you.
        </p>
      )}
      {groups.map((p) => {
        const ids = new Set(p.members);
        const owned = characters.owned.filter((c) => ids.has(c.id)),
          shared = characters.shared.filter((c) => ids.has(c.id));
        const remove = (character: Character) =>
          open({ mode: "remove", party: p, character });
        return (
          <Card key={p.id} className="gap-6 bg-slate-950/65 p-4 sm:p-6">
            <header className="flex flex-col items-center justify-between gap-4 sm:flex-row">
              <h2 className="min-w-0 self-start text-2xl font-bold wrap-anywhere sm:self-center">{p.name}</h2>
              <Portrait key={p.image} src={p.image} large />
            </header>
            {!owned.length && !shared.length && (
              <p className="text-muted-foreground">
                No characters in this party yet.
              </p>
            )}
            {!!owned.length && (
              <SheetList kind="Character" rows={owned} remove={remove} />
            )}
            {!!owned.length && !!shared.length && <hr />}
            {!!shared.length && (
              <SheetList
                kind="Character"
                rows={shared}
                shared
                remove={remove}
              />
            )}
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => open({ mode: "add", party: p })}>
                <UserPlus />
                Add Character
              </Button>
              <Button
                variant="outline"
                onClick={() => open({ mode: "edit", party: p })}
              >
                <Pencil />
                Edit Party
              </Button>
            </div>
          </Card>
        );
      })}
      <Button
        className="fixed right-6 bottom-6 z-10 h-12 px-5 shadow-lg"
        onClick={() => open({ mode: "create" })}
      >
        <Plus />
        Add Party
      </Button>
      <Dialog
        open={!!prompt}
        onOpenChange={(shown, details) => {
          if (!shown && !busy && (!editing || details.reason === "close-press"))
            open(null);
        }}
      >
        {mode && (
          <DialogContent
            key={mode}
            showCloseButton={!busy}
            className="max-h-[90dvh] overflow-y-auto"
          >
            <DialogTitle>{titles[mode]}</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {mode === "remove"
                ? `Are you sure you want to remove “${character?.name}” from “${party?.name}”?`
                : mode === "warning"
                  ? `Are you sure you want to delete “${party?.name}”? All characters will be kept.`
                  : mode === "delete"
                    ? `Type “${party?.name}” to confirm deletion.`
                    : mode === "add"
                      ? `Choose a character for ${party?.name}.`
                      : "Only you can see this party."}
            </DialogDescription>
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                if (mode === "warning") {
                  open({ mode: "delete", party });
                  return;
                }
                const form = new FormData(e.currentTarget);
                form.set("action", mode);
                if (party) form.set("party", String(party.id));
                if (character) form.set("character", String(character.id));
                setBusy(true);
                try {
                  const message = await saveParty(form);
                  if (message) setError(message);
                  else open(null);
                } catch (e) {
                  unstable_rethrow(e);
                  setError("Unable to save this change. Please try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {editing && <PartyFields party={party} error={error} />}
              {mode === "add" &&
                (choices.length ? (
                  <select
                    aria-label="Character"
                    name="character"
                    className="h-11 w-full rounded-lg border bg-background px-3"
                  >
                    {choices.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p>No other characters are available.</p>
                ))}
              {mode === "delete" && (
                <Input
                  aria-label="Party name"
                  name="confirm"
                  required
                  autoComplete="off"
                  aria-invalid={!!error}
                />
              )}
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter className="flex-wrap">
                {mode === "edit" && (
                  <Button
                    disabled={busy}
                    type="button"
                    variant="destructive"
                    className="mr-auto"
                    onClick={() => open({ mode: "warning", party })}
                  >
                    Delete Party
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={busy}
                  variant="outline"
                  onClick={() => open(null)}
                >
                  Cancel
                </Button>
                {!(mode === "add" && !choices.length) && (
                  <Button
                    type="submit"
                    disabled={busy}
                    variant={
                      editing || mode === "add" ? "default" : "destructive"
                    }
                  >
                    {mode === "create"
                      ? "Create"
                      : mode === "edit"
                        ? "Save"
                        : mode === "add"
                          ? "Add"
                          : mode === "warning"
                            ? "Continue"
                            : mode === "remove"
                              ? "Remove"
                              : "Delete"}
                  </Button>
                )}
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
