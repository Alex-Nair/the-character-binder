import { useState, type ReactNode } from "react";
import { ChevronRight, EyeOff } from "lucide-react";
import type { Sheet } from "@/lib/sheet/data";
import { colours, type Kind } from "@/lib/sheet/options";
import { Button } from "@/components/ui/button";
import { Icon, PencilButton } from "./cards";
import type { Entry } from "./editor";

type Props = {
  data: Sheet;
  edit: (kind: Kind, row: Entry) => void;
  test: (event: Sheet["Event"][number]) => void;
};

function Row({
  entry,
  edit,
  children,
  test,
}: {
  entry: Entry;
  edit?: () => void;
  test?: () => void;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const colour = "colour" in entry ? colours[entry.colour] : colours.White;
  const label = (
    <>
      <Icon name={entry.icon} />
      <span className="wrap-anywhere">{entry.name}</span>
    </>
  );
  return (
    <div>
      <div
        className="flex min-h-11 items-center gap-2 rounded-md border border-white/10 px-2"
        style={{
          backgroundColor:
            "color-mix(in srgb, " + colour + " 12%, var(--card))",
          borderLeft: "3px solid " + colour,
        }}
      >
        {children ? (
          <button
            type="button"
            aria-expanded={expanded}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 text-left font-semibold"
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight
              className={
                "size-4 shrink-0 transition-transform " +
                (expanded ? "rotate-90" : "")
              }
            />
            {label}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 py-2">
            {label}
          </div>
        )}
        {test && (
          <Button
            size="sm"
            className="bg-emerald-400 text-emerald-950 hover:bg-emerald-300"
            onClick={test}
          >
            Test
          </Button>
        )}
        {"hidden" in entry && entry.hidden && (
          <EyeOff
            aria-label="Hidden"
            className="size-4 shrink-0 text-muted-foreground"
          />
        )}
        {edit && <PencilButton name={entry.name} click={edit} />}
      </div>
      {children && (
        <div
          hidden={!expanded}
          className="mt-1 ml-3 space-y-1 border-l pl-2 sm:ml-5 sm:pl-4"
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function BlueprintTree({ data, edit, test }: Props) {
  const writer = data.role !== "READER";
  const pencil = (kind: Kind, row: Entry) =>
    writer ? () => edit(kind, row) : undefined;
  const groups = new Map<number, ReactNode[]>();
  for (const kind of ["Statistic", "Variable", "Feature", "Event"] as const) {
    for (const entry of data[kind]) {
      const items = groups.get(entry.sectionId) ?? [];
      items.push(
        <Row
          key={kind + entry.id}
          entry={entry}
          edit={pencil(kind, entry)}
          test={
            writer && "functionCode" in entry && !("activationState" in entry)
              ? () => test(entry)
              : undefined
          }
        />,
      );
      groups.set(entry.sectionId, items);
    }
  }
  if (!data.Category.length)
    return (
      <p className="text-center text-muted-foreground">No categories yet.</p>
    );
  return (
    <div className="mx-auto max-w-5xl space-y-2">
      {data.Category.map((category) => {
        const sections = data.Section.filter(
          (s) => s.categoryId === category.id,
        );
        return (
          <Row
            key={category.id}
            entry={category}
            edit={pencil("Category", category)}
          >
            {sections.length ? (
              sections.map((section) => (
                <Row
                  key={section.id}
                  entry={section}
                  edit={pencil("Section", section)}
                >
                  {groups.get(section.id) ?? (
                    <p className="p-2 text-sm text-muted-foreground">
                      No elements yet.
                    </p>
                  )}
                </Row>
              ))
            ) : (
              <p className="p-2 text-sm text-muted-foreground">
                No sections yet.
              </p>
            )}
          </Row>
        );
      })}
    </div>
  );
}
