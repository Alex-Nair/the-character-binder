"use client";
import { Button } from "@/components/ui/button";
import { Description } from "./description";
import { startDrag } from "./section-drag";
import {
  Activity,
  Axe,
  Backpack,
  Book,
  Bone,
  Brain,
  Castle,
  Coins,
  Compass,
  Crown,
  Dices,
  Eye,
  Feather,
  Flame,
  Gem,
  Heart,
  Key,
  Leaf,
  Moon,
  Scroll,
  Shield,
  Skull,
  Sparkles,
  Star,
  Sun,
  Sword,
  Target,
  User,
  Wand,
  Zap,
  Pencil,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Sheet } from "@/lib/sheet/data";
import { colours, type Kind } from "@/lib/sheet/options";
import type { Entry } from "./editor";

const symbols = {
  Activity,
  Axe,
  Backpack,
  Book,
  Bone,
  Brain,
  Castle,
  Coins,
  Compass,
  Crown,
  Dices,
  Eye,
  Feather,
  Flame,
  Gem,
  Heart,
  Key,
  Leaf,
  Moon,
  Scroll,
  Shield,
  Skull,
  Sparkles,
  Star,
  Sun,
  Sword,
  Target,
  User,
  Wand,
  Zap,
};
export function Icon({ name }: { name: string }) {
  const SymbolIcon = symbols[name as keyof typeof symbols];
  return name && Object.hasOwn(symbols, name) ? (
    <SymbolIcon className="inline size-5 shrink-0 align-text-bottom" />
  ) : null;
}
export function PencilButton({
  name,
  click,
}: {
  name: string;
  click: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={"Edit " + name}
      className="shrink-0 cursor-pointer rounded-md p-2 text-blue-300 hover:bg-blue-400/15"
      onClick={click}
    >
      <Pencil size={16} />
    </button>
  );
}
type Props = {
  execute: (row: Sheet["Event"][number]) => void;
  data: Sheet;
  section: Sheet["Section"][number];
  edit: (kind: Kind, row: Entry) => void;
  adjust: (stat: Sheet["Statistic"][number]) => void;
  send: (
    action: string,
    kind: Kind,
    id: number,
    values: Record<string, string>,
  ) => void;
};
function Slider({
  maximum,
  value,
  colour,
  name,
  editable,
  commit,
}: {
  value: number;
  maximum: number;
  colour: string;
  name: string;
  editable: boolean;
  commit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<number>();
  const track = colour === colours.Black ? "white" : "black";
  const fill = maximum > 0 ? ((draft ?? value) / maximum) * 100 : 0;
  if (!editable)
    return (
      <div
        className="h-3 flex-1 overflow-hidden rounded-full"
        style={{ backgroundColor: track }}
      >
        <div
          className="h-full"
          style={{
            background: colour,
            width: fill + "%",
          }}
        />
      </div>
    );
  return (
    <input
      type="range"
      aria-label={name}
      className="h-3 min-w-0 flex-1 cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-current [&::-webkit-slider-thumb]:ring-1 [&::-webkit-slider-thumb]:ring-slate-400 [&::-moz-range-thumb]:bg-current [&::-moz-range-track]:bg-transparent"
      style={{
        color: colour,
        background: `linear-gradient(to right, ${colour} ${fill}%, ${track} ${fill}%)`,
      }}
      min={0}
      max={Math.max(0, maximum)}
      disabled={maximum <= 0}
      step={1}
      value={draft ?? Math.round(value)}
      onChange={(e) => setDraft(e.target.valueAsNumber)}
      onPointerUp={(e) => commit(e.currentTarget.valueAsNumber)}
      onKeyUp={(e) => {
        if (draft !== undefined) commit(e.currentTarget.valueAsNumber);
      }}
      onPointerCancel={() => setDraft(undefined)}
    />
  );
}
export function SectionCard({
  data,
  section,
  edit,
  adjust,
  send,
  execute,
}: Props) {
  const write = data.role !== "READER";
  function handle(kind: Kind, row: Entry) {
    if (!write || data.sheet?.isBlueprint) return null;
    return (
      <span
        aria-hidden
        title="Drag to another section"
        className={"absolute top-0 left-0 h-10 touch-none cursor-grab select-none " +
          ("bar" in row && row.bar ? "w-32 max-w-[40%]" : "w-full")}
        onPointerDown={e => startDrag(e, row.name, section.id, section.categoryId,
          sectionId => send("relocate", kind, row.id, {
            categoryId: String(section.categoryId), sectionId: String(sectionId),
          }))}
      />
    );
  }
  function panel(kind: Kind, row: Entry, content: ReactNode, extra = "") {
    const colour = "colour" in row ? colours[row.colour] : "white";
    return (
      <div
        key={row.id}
        data-section={kind === "Section" ? section.id : undefined}
        data-category={kind === "Section" ? section.categoryId : undefined}
        data-element={kind !== "Section" ? kind : undefined}
        className={
          "relative min-w-0 rounded-xl border p-4 wrap-anywhere " + extra
        }
        style={{
          backgroundColor:
            "color-mix(in srgb, " + colour + " 12%, transparent)",
          borderColor: "color-mix(in srgb, " + colour + " 28%, #243046)",
        }}
      >
        {write && (
          <div className="absolute top-2 right-2 z-10">
            <PencilButton name={row.name} click={() => edit(kind, row)} />
          </div>
        )}
        {content}
      </div>
    );
  }
  const title = (row: Entry) => (
    <span className="font-semibold">
      <Icon name={row.icon} />{" "}
      {"displayName" in row ? row.displayName : row.name}
    </span>
  );
  const stats = data.Statistic.filter(
    (r) => r.sectionId === section.id && !r.concealed,
  );
  const vars = data.Variable.filter(
    (r) => r.sectionId === section.id && !r.concealed,
  );
  function isFeature(
    row: Sheet["Event"][number] | Sheet["Feature"][number],
  ): row is Sheet["Feature"][number] {
    return "activationState" in row;
  }
  const events = data.Event.filter(
    (r) => r.sectionId === section.id && !r.hidden,
  );
  const feats = data.Feature.filter(
    (r) => r.sectionId === section.id && !r.concealed,
  );
  function attributes(
    list: ((typeof stats)[number] | (typeof vars)[number])[],
  ) {
    return (
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
        {list.map((row) => {
          const maximum = row.maximum;
          const value = "value" in row ? row.value : row.calculated;
          const display =
            row.type === "PERCENTAGE"
              ? (maximum > 0 ? Math.ceil((value * 100) / maximum) : 0) + "%"
              : row.hasMaximum
                ? `${Math.round(value)} / ${Math.round(maximum)}`
                : Math.round(value);
          return panel(
            "value" in row ? "Statistic" : "Variable",
            row,
            <>
              {handle("value" in row ? "Statistic" : "Variable", row)}
              <div
                className={
                  row.bar ? "w-32 max-w-[45%] shrink-0" : "w-full text-center"
                }
              >
                {title(row)}
                <div className="mt-1 text-xl tabular-nums">
                  {write && "value" in row ? (
                    <button
                      className="cursor-pointer text-primary hover:underline"
                      onClick={() => adjust(row)}
                    >
                      {display}
                    </button>
                  ) : (
                    display
                  )}
                </div>
              </div>
              {row.bar && (
                <Slider
                  maximum={maximum}
                  key={value}
                  value={value}
                  name={row.name}
                  colour={colours[row.colour]}
                  editable={write && "value" in row}
                  commit={(n) =>
                    send("value", "Statistic", row.id, {
                      mode: "Set",
                      value: String(
                        row.type === "PERCENTAGE" ? (n / maximum) * 100 : n,
                      ),
                    })
                  }
                />
              )}
            </>,
            (row.bar ? "col-span-full flex items-center gap-3 " : "") +
              (write ? (row.bar ? "pr-11" : "px-11") : ""),
          );
        })}
      </div>
    );
  }
  return panel(
    "Section",
    section,
    <>
      <h3 className="pr-9 text-lg">{title(section)}</h3>
      {!!stats.length && attributes(stats)}
      {!!stats.length && !!vars.length && <hr className="border-white/20" />}
      {!!vars.length && attributes(vars)}
      {!!(stats.length || vars.length) && !!feats.length && (
        <hr className="border-white/20" />
      )}
      {[feats, events].map(
        (group, index) =>
          group.length > 0 && (
            <div key={index} className="space-y-4">
              {index === 1 &&
                !!(stats.length || vars.length || feats.length) && (
                  <hr className="border-white/20" />
                )}
              <div className="grid items-start gap-3 lg:grid-cols-2">
                {group.map((f) =>
                  panel(
                    isFeature(f) ? "Feature" : "Event",
                    f,
                    <>
                      <Dialog>
                        <DialogTrigger
                          aria-label={"View details for " + f.name}
                          className="absolute inset-0 cursor-pointer rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {handle(isFeature(f) ? "Feature" : "Event", f)}
                        </DialogTrigger>
                        <DialogContent className="max-h-[85dvh] overflow-y-auto wrap-anywhere sm:max-w-lg">
                          <DialogTitle className="pr-8">{title(f)}</DialogTitle>
                          {f.displaySubtitle && (
                            <p className="text-muted-foreground">
                              {f.displaySubtitle}
                            </p>
                          )}
                          <DialogDescription className="text-primary">
                            {isFeature(f)
                              ? f.activationState.charAt(0) +
                                f.activationState.slice(1).toLowerCase()
                              : "Event"}
                          </DialogDescription>
                          {f.displayDescription && (
                            <Description text={f.displayDescription} />
                          )}
                        </DialogContent>
                      </Dialog>
                      <div
                        className={
                          "flex items-center justify-between gap-2 " +
                          (write ? "pr-8" : "")
                        }
                      >
                        {title(f)}
                        {isFeature(f) &&
                          !f.activationState.startsWith("ALWAYS") && (
                            <input
                              type="checkbox"
                              className="relative z-10 disabled:pointer-events-none"
                              aria-label={"Enable " + f.name}
                              disabled={!write}
                              checked={f.activationState === "ENABLED"}
                              onChange={(e) =>
                                send(
                                  "toggle",
                                  "Feature",
                                  f.id,
                                  e.target.checked ? { enabled: "on" } : {},
                                )
                              }
                            />
                          )}
                      </div>
                      {f.displaySubtitle && (
                        <p className="text-sm text-muted-foreground">
                          {f.displaySubtitle}
                        </p>
                      )}
                      {!f.hideDescription && f.displayDescription && (
                        <Description text={f.displayDescription} />
                      )}
                      {write && !isFeature(f) && (
                        <Button
                          className="relative z-10 mt-4 bg-emerald-400 text-emerald-950 hover:bg-emerald-300"
                          onClick={() => execute(f)}
                        >
                          Execute
                        </Button>
                      )}
                    </>,
                  ),
                )}
              </div>
            </div>
          ),
      )}
    </>,
    "@container space-y-4",
  );
}
