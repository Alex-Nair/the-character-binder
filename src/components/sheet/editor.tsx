"use client";
import { useState, type ReactNode } from "react";
import {
  colours,
  icons,
  identifier,
  states,
  type Kind,
} from "@/lib/sheet/options";
import type { Sheet } from "@/lib/sheet/data";
import { Icon } from "./cards";
import { Input } from "@/components/ui/input";

function indent(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  const box = event.currentTarget;
  if (event.key === "Escape") {
    box.dataset.tabNavigation = "true";
    return;
  }
  const navigate = box.dataset.tabNavigation === "true";
  delete box.dataset.tabNavigation;
  if (
    navigate ||
    event.key !== "Tab" ||
    event.shiftKey ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey
  )
    return;
  event.preventDefault();
  box.setRangeText("    ", box.selectionStart, box.selectionEnd, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

export type Entry = Sheet[Kind][number];
export const control =
  "w-full rounded-lg border border-input bg-background p-2";
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      {label}
      {children}
    </label>
  );
}
export function Check({
  name,
  label,
  checked = false,
}: {
  name: string;
  label: string;
  checked?: boolean;
}) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  );
}
export function Editor({
  kind,
  row,
  sections,
  categories,
}: {
  kind: Kind;
  row?: Entry;
  categories?: Sheet["Category"];
  sections: Sheet["Section"];
}) {
  const attr = row && "identifier" in row ? row : undefined;
  const feature = row && "activationState" in row ? row : undefined;
  const feat = row && "functionCode" in row ? row : undefined;
  const [key, setKey] = useState(attr?.identifier ?? "");
  const [hasMax, setMax] = useState(attr?.hasMaximum ?? false);
  const [colour, setColour] = useState(
    row && "colour" in row ? row.colour : "White",
  );
  const [icon, setIcon] = useState(row?.icon ?? "");
  const container = kind === "Category" || kind === "Section";
  return (
    <>
      {categories && kind === "Section" && (
        <Field label="Category">
          <select
            className={control}
            name="categoryId"
            defaultValue={
              row && "categoryId" in row ? row.categoryId : categories[0]?.id
            }
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!container && (
        <Field label="Section">
          <select
            className={control}
            name="sectionId"
            defaultValue={
              row && "sectionId" in row ? row.sectionId : sections[0]?.id
            }
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {categories &&
                  categories.find((c) => c.id === s.categoryId)?.name + ": "}
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Name">
        <Input
          required
          name="name"
          defaultValue={row?.name}
          onChange={(e) => {
            if (!row) setKey(identifier(e.target.value));
          }}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Icon">
          <span className="flex items-center gap-2">
            <Icon name={icon} />
            <select
              className={control + " min-w-0"}
              name="icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
            >
              <option value="">No icon</option>
              {icons.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </span>
        </Field>
        {kind !== "Category" && (
          <Field label="Colour">
            <select
              className={control + " border-l-8"}
              style={{ borderLeftColor: colours[colour] }}
              name="colour"
              value={colour}
              onChange={(e) => setColour(e.target.value)}
            >
              {Object.keys(colours).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <Field label="Order">
        <Input
          type="number"
          name="sortOrder"
          required
          defaultValue={row?.sortOrder ?? 0}
        />
      </Field>
      {container ? null : kind === "Feature" || kind === "Event" ? (
        <>
          <Field label="Subtitle">
            <Input name="subtitle" defaultValue={feat?.subtitle} />
          </Field>
          <Field label="Description (*italic*, **bold**, <hr>)">
            <textarea
              aria-describedby="indent-hint"
              onKeyDown={indent}
              rows={5}
              className={control}
              name="description"
              defaultValue={feat?.description}
            />
          </Field>
          <Field label="BinderScript">
            <textarea
              aria-describedby="indent-hint"
              onKeyDown={indent}
              rows={5}
              spellCheck={false}
              className={control + " font-mono"}
              name="functionCode"
              placeholder={
                kind === "Event"
                  ? "param amount: number\nhealth -= amount"
                  : undefined
              }
              defaultValue={feat?.functionCode}
            />
          </Field>
          <p id="indent-hint" className="text-xs text-muted-foreground">
            Tab indents. Press Esc then Tab to move to the next field.
          </p>
          <Check
            name="hideDescription"
            label="Hide description"
            checked={feat?.hideDescription}
          />
          {kind === "Feature" ? (
            <>
              <Field label="Is enabled">
                <select
                  name="activationState"
                  className={control}
                  defaultValue={feature?.activationState}
                >
                  {states.map((s) => (
                    <option key={s} value={s}>
                      {s.charAt(0) + s.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Execution order">
                <Input
                  required
                  type="number"
                  name="executionOrder"
                  defaultValue={feature?.executionOrder ?? 0}
                />
              </Field>
            </>
          ) : (
            <p className="text-muted-foreground">
              Declare parameters at the top, one per line. Types: string,
              number, boolean, list.
            </p>
          )}
        </>
      ) : (
        <>
          <Field label="Identifier">
            <Input
              name="identifier"
              required
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </Field>
          {attr && key !== attr.identifier && (
            <p className="text-amber-300">
              Changing the identifier may break functions that use it.
            </p>
          )}
          <label className="flex gap-2">
            <input
              type="checkbox"
              name="hasMaximum"
              checked={hasMax}
              onChange={(e) => setMax(e.target.checked)}
            />
            Has maximum
          </label>
          {hasMax && (
            <>
              <Field label="Type">
                <select
                  name="type"
                  className={control}
                  defaultValue={attr?.type}
                >
                  <option value="STANDARD">Standard</option>
                  <option value="PERCENTAGE">Percentage</option>
                </select>
              </Field>
              <Check name="bar" label="Bar" checked={attr?.bar} />
            </>
          )}
        </>
      )}
      {(kind === "Feature" || kind === "Event" || kind === "Variable") && (
        <Check
          name="hidden"
          label="Hidden (reduces clutter only, not private)"
          checked={row && "hidden" in row && row.hidden}
        />
      )}
    </>
  );
}
