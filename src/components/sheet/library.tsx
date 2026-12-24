"use client";

import { LoadBackup } from "./backup";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useLayoutEffect, useState, type SubmitEvent } from "react";
import { ChevronRight, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { listSheets } from "@/lib/sheet/list";

export type Lists = Awaited<ReturnType<typeof listSheets>>;
type Kind = "Character" | "Blueprint";
type Errors = {
  blueprintId?: string;
  name?: string;
  system?: string;
  form?: string;
};
type FormProps = {
  initial?: { name: string; system: string | null; image: string };
  kind: Kind;
  blueprints?: { id: number; name: string; owner: string | null }[];
  cancel: () => void;
  create: (data: FormData) => Promise<Errors>;
};

function validUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function Portrait({
  large,
  src,
  preview,
  onError,
}: {
  src: string;
  large?: boolean;
  preview?: boolean;
  onError?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !validUrl(src)) return null;
  return (
    // Arbitrary user-provided hosts should load directly in the browser.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={preview ? "Image preview" : ""}
      referrerPolicy="no-referrer"
      onError={() => {
        setFailed(true);
        onError?.();
      }}
      className={
        preview
          ? "mx-auto mt-3 max-h-[35dvh] max-w-full rounded-lg object-contain"
          : large
            ? "h-48 w-auto max-w-full rounded-lg object-contain sm:h-60 sm:max-w-[60%] sm:object-right"
            : "size-20 shrink-0 rounded-lg object-cover object-center sm:size-24"
      }
    />
  );
}

export function SheetList({
  kind,
  rows,
  remove,
  shared = false,
}: {
  kind: Kind;
  rows: Lists["owned"];
  remove?: (row: Lists["owned"][number]) => void;
  shared?: boolean;
}) {
  const noun = kind.toLowerCase();
  const path = kind === "Blueprint" ? "/blueprints" : "/characters";
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">
        {shared ? "Shared with me" : `My ${noun}s`}
      </h2>
      {!rows.length && (
        <p className="text-muted-foreground">
          {shared
            ? `No ${noun}s have been shared with you yet.`
            : `Use New ${kind} to create your first ${noun}.`}
        </p>
      )}
      <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {rows.map((row) => (
          <li key={row.id} className="relative min-w-0">
            <Link
              href={`${path}/${row.id}`}
              className="group block rounded-xl focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Card className="min-h-26 flex-row items-center gap-4 p-3 transition-colors group-hover:ring-primary/60 sm:min-h-30">
                {/* A direct first-child image triggers Card's edge-to-edge cover styling. */}
                <span className="shrink-0 empty:hidden">
                  <Portrait key={row.image} src={row.image} />
                </span>
                <div className="min-w-0 flex-1 px-1">
                  <h3
                    title={row.name}
                    className="truncate text-lg font-semibold group-hover:text-primary"
                  >
                    {row.name}
                  </h3>
                  {kind === "Character" && (
                    <p
                      title={row.system ?? undefined}
                      className="truncate text-muted-foreground"
                    >
                      {row.system}
                    </p>
                  )}
                  {shared && (
                    <p
                      className="mt-1 truncate text-sm"
                      title={`Owned by ${row.owner} · ${row.writeAccess ? "Write Access" : "Read Access"}`}
                    >
                      Owned by {row.owner} ·{" "}
                      <span className="text-primary">
                        {row.writeAccess ? "Write Access" : "Read Access"}
                      </span>
                    </p>
                  )}
                </div>
                {remove ? (
                  <span className="w-8 shrink-0" />
                ) : (
                  <ChevronRight className="mr-1 size-5 shrink-0 text-muted-foreground" />
                )}
              </Card>
            </Link>
            {remove && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Remove " + row.name + " from party"}
                className="absolute top-1/2 right-2 -translate-y-1/2 hover:text-destructive"
                onClick={() => remove(row)}
              >
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CreateForm({
  initial,
  kind,
  blueprints = [],
  cancel,
  create,
}: FormProps) {
  const [system, setSystem] = useState(initial?.system ?? "");
  const fields =
    kind === "Blueprint" ? (["name"] as const) : (["name", "system"] as const);
  const [image, setImage] = useState(initial?.image ?? "");
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const url = image.trim();
  const warning = !!url && (!validUrl(url) || failed === url);

  useEffect(() => {
    const timer = setTimeout(() => setPreview(url), 350);
    return () => clearTimeout(timer);
  }, [url]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      setErrors(await create(new FormData(event.currentTarget)));
    } catch (error) {
      unstable_rethrow(error);
      setErrors({
        form: `Could not create the ${kind.toLowerCase()}. Please try again.`,
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" noValidate onSubmit={submit} className="space-y-4">
      {!initial && kind === "Character" && (
        <div>
          <label htmlFor="blueprintId">Blueprint</label>
          <select
            id="blueprintId"
            name="blueprintId"
            defaultValue=""
            disabled={pending}
            className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 aria-invalid:border-destructive"
            aria-invalid={!!errors.blueprintId}
            aria-describedby="blueprint-error"
            onChange={(event) => {
              const choice = blueprints.find(
                (b) => String(b.id) === event.target.value,
              );
              setSystem(choice?.name ?? "");
              setErrors((prev) => ({
                ...prev,
                blueprintId: undefined,
                system: undefined,
              }));
            }}
          >
            <option value="">No Blueprint</option>
            {blueprints.map(({ id, name, owner }) => (
              <option key={id} value={id}>
                {name}
                {owner ? ` (made by: ${owner})` : ""}
              </option>
            ))}
          </select>
          <p
            id="blueprint-error"
            aria-live="polite"
            className="mt-1 text-destructive empty:hidden"
          >
            {errors.blueprintId}
          </p>
        </div>
      )}
      {fields.map((key) => (
        <div key={key}>
          <label htmlFor={key}>
            {key === "name" ? `${kind} name` : "System"}
          </label>
          <Input
            defaultValue={key === "name" ? initial?.name : undefined}
            id={key}
            name={key}
            required
            readOnly={pending}
            className="mt-2 h-11 dark:aria-invalid:border-destructive"
            aria-invalid={!!errors[key]}
            aria-describedby={key + "-error"}
            value={key === "system" ? system : undefined}
            onChange={(event) => {
              if (key === "system") setSystem(event.target.value);
              setErrors((prev) => ({ ...prev, [key]: undefined }));
            }}
          />
          <p
            id={key + "-error"}
            aria-live="polite"
            className="mt-1 text-destructive empty:hidden"
          >
            {errors[key]}
          </p>
        </div>
      ))}
      <div>
        <label htmlFor="image">
          Image URL <span className="text-muted-foreground">(optional)</span>
        </label>
        <Input
          id="image"
          name="image"
          type="url"
          value={image}
          readOnly={pending}
          onChange={(e) => {
            setImage(e.target.value);
            setFailed("");
          }}
          aria-describedby="image-warning"
          className={
            "mt-2 h-11 " +
            (warning
              ? "border-amber-400 focus-visible:border-amber-400 focus-visible:ring-amber-400/30"
              : "")
          }
        />
        <p
          id="image-warning"
          aria-live="polite"
          className="mt-2 text-amber-300 empty:hidden"
        >
          {warning &&
            `Invalid URL or image unavailable. You can still create the ${kind.toLowerCase()}.`}
        </p>
        {preview && preview === url && !warning && (
          <Portrait
            key={url}
            src={url}
            preview
            onError={() => setFailed(url)}
          />
        )}
      </div>
      {errors.form && (
        <p role="alert" className="text-destructive">
          {errors.form}
        </p>
      )}
      {!initial && (
        <LoadBackup
          blueprint={kind === "Blueprint"}
          disabled={pending}
          setPending={setPending}
        />
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending}
          className="bg-emerald-400 text-emerald-950 hover:bg-emerald-300"
        >
          {pending ? "Creating…" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function SheetLibrary({
  owned,
  shared,
  kind,
  create,
  blueprints,
}: Lists & Omit<FormProps, "cancel">) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <div className="px-5 pt-16 pb-28 sm:px-10 lg:px-16">
      <h1 className="mb-9 text-3xl font-bold tracking-tight">{kind}s</h1>
      <SheetList kind={kind} rows={owned} />
      <hr className="my-8" />
      <SheetList kind={kind} rows={shared} shared />
      <Button
        className="fixed right-6 bottom-6 z-10 h-12 px-5 shadow-lg"
        onClick={() => setOpen(true)}
      >
        <Plus /> New {kind}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(shown, details) => {
          if (shown || details.reason === "close-press") setOpen(shown);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>New {kind}</DialogTitle>
          <DialogDescription>
            {kind === "Blueprint"
              ? "Choose a name for your blueprint."
              : "Choose a name and the system you’re playing."}
          </DialogDescription>
          <CreateForm
            kind={kind}
            blueprints={blueprints}
            create={create}
            cancel={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
