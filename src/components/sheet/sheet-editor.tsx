"use client";
import { useState, useLayoutEffect, useRef, type SubmitEvent } from "react";
import { unstable_rethrow } from "next/navigation";
import { DownloadBackup } from "./backup";
import { MigrationDialog } from "./migration";
import { CreateForm } from "./library";
import { copySheet } from "@/lib/sheet/transfer-actions";
import { Settings, Plus, EyeOff, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Icon, SectionCard, PencilButton } from "@/components/sheet/cards";
import { EventInputs } from "@/components/sheet/event-inputs";
import { Metadata } from "@/components/sheet/metadata";
import {
  Editor,
  Field,
  Check,
  control,
  type Entry,
} from "@/components/sheet/editor";
import { kinds, type Kind } from "@/lib/sheet/options";
import type { Sheet } from "@/lib/sheet/data";
import { original } from "@/lib/sheet/version";
import { useSheetSync } from "./use-sheet-sync";
import type { sheetActions } from "@/lib/sheet/actions";
import { BlueprintTree } from "./blueprint-tree";
import { EventTest, type Preview, type Tester } from "./event-test";

type Mode =
  | "Add"
  | "Settings"
  | "Clone"
  | "Convert"
  | "Share"
  | "Warning"
  | "Destroy"
  | "Edit"
  | "Delete"
  | "Value"
  | "Execute"
  | "EventError"
  | "Errors"
  | "Hidden";
type Modal = { openedAt?: number; mode: Mode; kind?: Kind; row?: Entry };

type Actions = ReturnType<typeof sheetActions>;
export function SheetEditor({
  initial,
  saveSheet,
  pollSheet,
  testEvent,
}: {
  initial: Sheet;
  saveSheet: Actions["saveSheet"];
  pollSheet: Actions["pollSheet"];
  testEvent?: Tester;
}) {
  const blueprint = initial.sheet.isBlueprint;
  const noun = blueprint ? "blueprint" : "character";
  const settings = blueprint ? "Blueprint settings" : "Character settings";
  const [migrating, setMigrating] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [data, setData] = useState(initial);
  const [previous, setPrevious] = useState(initial);
  const tabs = useRef<HTMLElement>(null);
  const editor = useRef<HTMLFormElement>(null);
  const [selected, select] = useState(
    blueprint ? -1 : (initial.Category[0]?.id ?? 0),
  );
  const [modal, setModal] = useState<Modal | null>(null);
  const [error, setError] = useState("");
  const [eventLogs, setEventLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  if (previous !== initial) {
    setPrevious(initial);
    setData(initial);
  }
  const { sheet, role } = data;
  const delayed = useSheetSync(data, setData, setModal, pollSheet);
  const write = role !== "READER";
  const category = data.Category.find((c) => c.id === selected);
  const navigation = blueprint
    ? [{ id: -1, name: "Blueprint", icon: "" }]
    : data.Category;
  const activeTab = navigation.find((c) => c.id === selected);
  const sections = blueprint
    ? data.Category.flatMap((c) =>
        data.Section.filter((s) => s.categoryId === c.id),
      )
    : data.Section.filter((s) => s.categoryId === selected);
  const hidden = blueprint
    ? []
    : [
        ...data.Statistic,
        ...data.Variable,
        ...data.Feature,
        ...data.Event,
      ].filter(
        (r) => r.concealed && sections.some((s) => s.id === r.sectionId),
      );
  const { mode, kind, row } = modal ?? {};
  function open(next: Modal | null) {
    setMigrating(false);
    setModal(next ? { openedAt: sheet.revision, ...next } : null);
    setError("");
  }
  function edit(kind: Kind, row: Entry) {
    open({ mode: "Edit", kind, row });
  }
  useLayoutEffect(() => () => setModal(null), []);
  useLayoutEffect(() => {
    const nav = tabs.current;
    const active = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!nav || !active) return;
    const offset =
      active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    if (offset < 0 || offset + active.clientWidth > nav.clientWidth) {
      nav.scrollBy({
        left: offset + (active.clientWidth - nav.clientWidth) / 2,
      });
    }
  }, [category?.id, category?.sortOrder, category?.name]);
  async function save(form: FormData, dialog = false) {
    if (dialog) setBusy(true);
    if (mode === "Execute") setEventLogs([]);
    setError("");
    try {
      const action = form.get("action");
      const base =
        dialog && (action === "destroy" || action === "delete")
          ? String(modal?.openedAt ?? sheet.revision)
          : original(data, form, dialog ? row : undefined);
      if (!form.has("original")) form.set("original", base);
      let result = await saveSheet(sheet.id, form);
      while (result.error !== undefined && result.data) {
        const latest = result.data;
        setData((current) =>
          current.sheet.revision > latest.sheet.revision ? current : latest,
        );
        if (
          typeof action !== "string" ||
          !["save", "metadata", "value", "toggle"].includes(action)
        )
          break;
        const version = original(latest, form);
        if (action !== "metadata" && version === "missing") {
          setError("This element was deleted. Your changes were not saved.");
          return;
        }
        if (
          !window.confirm(
            "Another user has already changed this element. Continue edit?\n\nSaving your draft will overwrite their changes to this element.",
          )
        )
          return;
        // Retry only against the version just confirmed. A further edit
        // during the prompt needs its own confirmation.
        form.set("original", version);
        result = await saveSheet(sheet.id, form);
      }
      if (mode === "Execute") setEventLogs(result.logs);
      if (result.error !== undefined) {
        if (mode === "Execute") setModal({ mode: "EventError", kind, row });
        setError(result.error);
        const input = editor.current?.elements.namedItem(result.field);
        if (dialog && input instanceof HTMLElement) {
          input.setAttribute("aria-invalid", "true");
          input.setAttribute("aria-describedby", "sheet-error");
          input.focus();
        }
        return;
      }
      const saved = result.data;
      setData((current) =>
        current.sheet.revision > saved.sheet.revision ? current : saved,
      );
      if (!blueprint && result.created) select(result.created);
      if (dialog) {
        if (mode === "Execute" && result.logs.length)
          open({ mode: "EventError", kind, row });
        else if (mode === "Share") refresh((n) => n + 1);
        else open(null);
      }
    } catch (e) {
      unstable_rethrow(e);
      if (mode === "Execute") setModal({ mode: "EventError", kind, row });
      setError("Unable to save this change. Please try again.");
    } finally {
      if (dialog) setBusy(false);
    }
  }
  function send(
    action: string,
    kind: Kind,
    id: number,
    values: Record<string, string>,
  ) {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      ...values,
      action,
      kind,
      id: String(id),
    }))
      form.set(key, value);
    void save(form);
  }
  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    if (kind) form.set("kind", kind);
    if (row) form.set("id", String(row.id));
    if (!blueprint) form.set("categoryId", String(selected));
    form.set("action", mode === "Edit" ? "save" : mode!.toLowerCase());
    void save(form, true);
  }
  const deleting = mode === "Delete" || mode === "Destroy";
  const confirmName =
    mode === "Destroy"
      ? sheet.name
      : kind === "Category" || kind === "Section"
        ? row?.name
        : null;
  const cloneTitle = blueprint ? "Clone Blueprint" : "Clone Character";
  const title =
    mode === "Clone"
      ? cloneTitle
      : mode === "Convert"
        ? "Convert to Blueprint"
        : mode === "Execute"
          ? "Execute " + row?.name
          : mode === "EventError"
            ? error
              ? "Event failed"
              : "Event result"
            : mode === "Errors"
              ? "BinderScript messages"
              : mode === "Edit"
                ? (row ? "Edit " : "New ") + kind
                : mode === "Value"
                  ? row?.name
                  : mode === "Delete"
                    ? "Delete " + kind + "?"
                    : mode === "Warning"
                      ? "Delete this " + noun + "?"
                      : mode === "Destroy"
                        ? "Confirm " + noun + " deletion"
                        : mode === "Share"
                          ? "Manage access"
                          : mode === "Hidden"
                            ? "Hidden entries"
                            : mode === "Add"
                              ? "Add to sheet"
                              : settings;
  return (
    <div className="min-w-0 px-4 pt-4 pb-28 sm:px-8">
      <header className="relative flex min-h-10 items-center justify-center px-12">
        <h1 className="text-center text-2xl font-bold wrap-anywhere">
          {sheet.name}
        </h1>
        <Button
          aria-label={settings}
          className="absolute right-0"
          variant="ghost"
          onClick={() => open({ mode: "Settings" })}
        >
          <Settings />
        </Button>
      </header>
      <nav
        ref={tabs}
        aria-label={blueprint ? "Blueprint tabs" : "Categories"}
        className="my-3 overflow-x-auto pb-2"
      >
        <div className="mx-auto flex w-max gap-2">
          {[...navigation, { id: 0, name: "Metadata", icon: "" }].map((c) => (
            <Button
              key={c.id}
              title={c.name}
              aria-pressed={c.id === (activeTab?.id ?? 0)}
              variant={c.id === (activeTab?.id ?? 0) ? "default" : "outline"}
              className={blueprint ? "h-10 w-36 sm:w-56" : "h-10 w-72"}
              onClick={() => {
                select(c.id);
                setError("");
              }}
            >
              <Icon name={c.icon} />
              <span className="truncate">{c.name}</span>
            </Button>
          ))}
        </div>
      </nav>
      <h2 className="mb-4 text-center text-xl font-semibold wrap-anywhere">
        <Icon name={activeTab?.icon ?? ""} /> {activeTab?.name ?? "Metadata"}
      </h2>
      {delayed && (
        <p role="status" className="text-center text-amber-300">
          Live updates delayed. Retrying…
        </p>
      )}
      {error && !modal && (
        <p role="alert" className="text-center text-destructive">
          {error}
        </p>
      )}
      {blueprint && selected === -1 ? (
        <BlueprintTree
          data={data}
          move={(kind, id, destination) => send("relocate", kind, id, {
            [kind === "Section" ? "categoryId" : "sectionId"]: String(destination),
          })}
          edit={edit}
          test={(e) =>
            setPreview({ id: e.id, name: e.name, source: e.functionCode })
          }
        />
      ) : category ? (
        <div className="space-y-5">
          {!sections.length && (
            <p className="text-center text-muted-foreground">
              No sections yet.
            </p>
          )}
          {sections.map((section) => (
            <SectionCard
              execute={(row) => open({ mode: "Execute", kind: "Event", row })}
              key={section.id}
              {...{ section, data, edit, send }}
              adjust={(row) => open({ mode: "Value", kind: "Statistic", row })}
            />
          ))}
        </div>
      ) : (
        <Metadata sheet={sheet} write={write} save={save} />
      )}
      {!write && !!hidden.length && (
        <details className="my-4 rounded-lg border p-4">
          <summary className="cursor-pointer">Hidden entries ({hidden.length})</summary>
          {hidden.map(h => (
            <div className="mt-3 wrap-anywhere" key={("value" in h ? "s" : "identifier" in h ? "v" : "activationState" in h ? "f" : "e") + h.id}>
              {"identifier" in h ? (
                <p>{h.displayName} · {"value" in h ? h.value : h.calculated}</p>
              ) : (
                <>
                  <p className="font-semibold">{h.name}</p>
                  <p>{h.displaySubtitle}</p>
                  <p className="whitespace-pre-wrap">{h.displayDescription}</p>
                </>
              )}
            </div>
          ))}
        </details>
      )}
      {write && (!blueprint || selected === -1) && (
        <div className="fixed right-5 bottom-5 z-10 flex items-center gap-3 rounded-full border bg-card p-2 shadow-xl">
          {!!data.messages.length && (
            <Button
              variant="ghost"
              className="text-amber-300"
              aria-label="BinderScript messages"
              onClick={() => open({ mode: "Errors" })}
            >
              <CircleAlert /> {data.messages.length}
            </Button>
          )}
          {!!hidden.length && (
            <Button
              variant="ghost"
              aria-label="Hidden entries"
              onClick={() => open({ mode: "Hidden" })}
            >
              <EyeOff />
            </Button>
          )}
          {category && (
            <PencilButton
              name={category.name}
              click={() => edit("Category", category)}
            />
          )}
          <Button
            className="size-11 rounded-full"
            aria-label="Add to sheet"
            onClick={() => open({ mode: "Add" })}
          >
            <Plus />
          </Button>
        </div>
      )}
      <Dialog
        open={
          !!modal &&
          (write ||
            mode === "Settings" ||
            mode === "Clone" ||
            mode === "Convert")
        }
        onOpenChange={(v, details) => {
          if (
            (mode === "Edit" ||
              mode === "Execute" ||
              mode === "Clone" ||
              mode === "Convert") &&
            details.reason !== "close-press"
          )
            return;
          if (!v && !busy) open(null);
        }}
      >
        {modal &&
          (write ||
            mode === "Settings" ||
            mode === "Clone" ||
            mode === "Convert") && (
            <DialogContent
              key={mode + String(kind) + revision}
              showCloseButton={!busy}
              className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
            >
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription
                className={deleting || mode === "Warning" ? "" : "sr-only"}
              >
                {deleting || mode === "Warning"
                  ? "This permanently deletes " +
                    (row?.name ?? sheet.name) +
                    " and everything inside it. This cannot be undone."
                  : sheet.name}
              </DialogDescription>
              {mode === "EventError" ? (
                <>
                  {eventLogs.map((message, i) => (
                    <p
                      key={i}
                      className="whitespace-pre-wrap wrap-anywhere text-white"
                    >
                      {message}
                    </p>
                  ))}
                  {error ? (
                    <>
                      <p role="alert" className="text-destructive">
                        {error}
                      </p>
                      <Button
                        onClick={() => open({ mode: "Execute", kind, row })}
                      >
                        Try again
                      </Button>
                    </>
                  ) : (
                    <Button onClick={() => open(null)}>Done</Button>
                  )}
                </>
              ) : mode === "Errors" ? (
                <ol className="divide-y wrap-anywhere">
                  {data.messages.map((issue, index) => (
                    <li key={index} className="space-y-1 py-3">
                      <strong>{issue.name}</strong>
                      <p className="text-xs text-muted-foreground">
                        Line {issue.line}, column {issue.column}
                      </p>
                      <p
                        className={
                          "log" in issue && issue.log
                            ? "whitespace-pre-wrap text-white"
                            : "text-amber-300"
                        }
                      >
                        {issue.message}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : mode === "Add" ? (
                kinds.map((k) => (
                  <Button
                    key={k}
                    variant="outline"
                    disabled={
                      k !== "Category" &&
                      ((blueprint ? !data.Category.length : !category) ||
                        (k !== "Section" && !sections.length))
                    }
                    onClick={() => open({ mode: "Edit", kind: k })}
                  >
                    {k}
                  </Button>
                ))
              ) : mode === "Hidden" ? (
                hidden.map((h) => (
                  <Button
                    key={
                      ("value" in h
                        ? "s"
                        : "identifier" in h
                          ? "v"
                          : "activationState" in h
                            ? "f"
                            : "e") + h.id
                    }
                    variant="outline"
                    onClick={() =>
                      edit(
                        "value" in h
                          ? "Statistic"
                          : "identifier" in h
                            ? "Variable"
                            : "activationState" in h
                              ? "Feature"
                              : "Event",
                        h,
                      )
                    }
                  >
                    {"value" in h
                      ? "Statistic"
                      : "identifier" in h
                        ? "Variable"
                        : "activationState" in h
                          ? "Feature"
                          : "Event"}{" "}
                    · {h.name}
                  </Button>
                ))
              ) : mode === "Clone" || mode === "Convert" ? (
                <CreateForm
                  kind={
                    blueprint || mode === "Convert" ? "Blueprint" : "Character"
                  }
                  initial={{
                    name:
                      mode === "Clone"
                        ? sheet.name + " (Copy)"
                        : (sheet.system ?? ""),
                    system: sheet.system,
                    image: sheet.image,
                  }}
                  cancel={() => open({ mode: "Settings" })}
                  create={(form) =>
                    copySheet(
                      sheet.id,
                      mode === "Clone" ? "clone" : "convert",
                      form,
                    )
                  }
                />
              ) : mode === "Settings" ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => open({ mode: "Clone" })}
                  >
                    {cloneTitle}
                  </Button>
                  {!blueprint && (
                    <Button
                      variant="outline"
                      onClick={() => open({ mode: "Convert" })}
                    >
                      Convert to Blueprint
                    </Button>
                  )}
                  <DownloadBackup sheet={sheet} limit={data.restoreLimit} />
                  {role === "OWNER" && (
                    <>
                      <Button onClick={() => open({ mode: "Share" })}>
                        Manage access
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => open({ mode: "Warning" })}
                      >
                        Delete {noun}
                      </Button>
                    </>
                  )}
                </>
              ) : mode === "Warning" ? (
                <Button
                  variant="destructive"
                  onClick={() => open({ mode: "Destroy" })}
                >
                  Continue
                </Button>
              ) : (
                <form
                  ref={editor}
                  className="space-y-4"
                  onSubmit={submit}
                  onInput={(event) => {
                    if (event.target instanceof HTMLElement) {
                      event.target.removeAttribute("aria-invalid");
                      event.target.removeAttribute("aria-describedby");
                    }
                    setError("");
                  }}
                >
                  {mode === "Execute" && row && "functionCode" in row && (
                    <EventInputs source={row.functionCode} />
                  )}
                  {mode === "Edit" && kind && (
                    <Editor
                      categories={blueprint ? data.Category : undefined}
                      kind={kind}
                      row={row}
                      sections={sections}
                    />
                  )}
                  {deleting && confirmName && (
                    <Field label={"Type “" + confirmName + "” to confirm"}>
                      <Input required name="confirm" autoComplete="off" />
                    </Field>
                  )}
                  {mode === "Value" && row && "value" in row && (
                    <>
                      <Field label="Operation">
                        <select name="mode" className={control}>
                          <option>Set</option>
                          <option>Add</option>
                          <option>Subtract</option>
                        </select>
                      </Field>
                      <Field
                        label={
                          row.type === "PERCENTAGE"
                            ? "Value (0–100%)"
                            : row.hasMaximum
                              ? "Value (0–" + row.maximum + ")"
                              : "Value"
                        }
                      >
                        <Input
                          required
                          name="value"
                          type="number"
                          step="any"
                          min={row.hasMaximum ? 0 : undefined}
                          defaultValue={
                            row.type === "PERCENTAGE"
                              ? row.maximum > 0
                                ? (row.value / row.maximum) * 100
                                : 0
                              : row.value
                          }
                        />
                      </Field>
                    </>
                  )}
                  {mode === "Share" && (
                    <>
                      {[false, true].map((write) => (
                        <div key={String(write)}>
                          <h3 className="font-semibold">
                            {write ? "Writers" : "Readers"}
                          </h3>
                          {data.access
                            .filter((a) => a.write === write)
                            .map((a) => (
                              <div
                                key={a.id}
                                className="flex items-center justify-between gap-2 border-b py-1"
                              >
                                <span className="wrap-anywhere">{a.name}</span>
                                <Button
                                  type="button"
                                  disabled={busy}
                                  variant="ghost"
                                  className="text-destructive"
                                  onClick={() => {
                                    const form = new FormData();
                                    form.set("action", "remove");
                                    form.set("user", String(a.id));
                                    void save(form, true);
                                  }}
                                >
                                  Remove
                                </Button>
                              </div>
                            ))}
                        </div>
                      ))}
                      <Field label="Username">
                        <Input required name="username" />
                      </Field>
                      <Check name="writeAccess" label="Write access" />
                    </>
                  )}
                  {error && (
                    <p
                      id="sheet-error"
                      role="alert"
                      className="text-destructive"
                    >
                      {error}
                    </p>
                  )}
                  {mode === "Edit" && kind === "Event" && row && (
                    <Button
                      type="button"
                      disabled={busy}
                      variant="outline"
                      onClick={() => {
                        if (blueprint && editor.current) {
                          const draft = new FormData(editor.current);
                          setPreview({
                            id: row.id,
                            name: row.name,
                            source: String(draft.get("functionCode") ?? ""),
                            draft: true,
                          });
                        } else open({ mode: "Execute", kind, row });
                      }}
                    >
                      {blueprint ? "Test Event" : "Execute saved event"}
                    </Button>
                  )}
                  <DialogFooter className="flex-wrap">
                    {!blueprint && mode === "Edit" && row && (
                      <Button
                        type="button"
                        disabled={busy}
                        variant="outline"
                        onClick={() => setMigrating(true)}
                      >
                        Migrate
                      </Button>
                    )}
                    {mode === "Edit" && row && (
                      <Button
                        type="button"
                        disabled={busy}
                        variant="destructive"
                        className="mr-auto"
                        onClick={() => open({ ...modal, mode: "Delete" })}
                      >
                        Delete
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
                    <Button
                      disabled={busy}
                      className={
                        mode === "Execute"
                          ? "bg-emerald-400 text-emerald-950 hover:bg-emerald-300"
                          : undefined
                      }
                      variant={deleting ? "destructive" : "default"}
                      type="submit"
                    >
                      {busy
                        ? "Saving…"
                        : deleting
                          ? "Delete"
                          : mode === "Execute"
                            ? "Execute"
                            : mode === "Share"
                              ? "Add or update"
                              : mode === "Edit" && !row
                                ? "Create"
                                : "Save"}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </DialogContent>
          )}
      </Dialog>
      {migrating && write && !blueprint && mode === "Edit" && row && kind && (
        <MigrationDialog
          source={{
            from: sheet.id,
            id: row.id,
            kind,
            revision: modal?.openedAt ?? sheet.revision,
          }}
          cancel={() => setMigrating(false)}
          done={() => open(null)}
        />
      )}
      {write && preview && testEvent && (
        <EventTest
          sheetId={sheet.id}
          preview={preview}
          run={testEvent}
          close={() => setPreview(undefined)}
        />
      )}
    </div>
  );
}
