"use client";
import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Field } from "./editor";
import type { Sheet } from "@/lib/sheet/data";
function valid(url: string) {
  try {
    return ["http:", "https:"].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}
export function Metadata({
  sheet,
  write,
  save,
}: {
  sheet: Sheet["sheet"];
  write: boolean;
  save: (f: FormData) => void;
}) {
  const [image, setImage] = useState(sheet.image);
  const [previous, setPrevious] = useState(sheet.image);
  if (previous !== sheet.image) {
    setPrevious(sheet.image);
    setImage(sheet.image);
  }
  const [bad, setBad] = useState("");
  const [empty, setEmpty] = useState<Record<string, boolean>>({});
  const bases = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const warning = image && (!valid(image) || bad === image);
  return (
    <div className="mx-auto max-w-xl space-y-5 rounded-xl border bg-card p-6">
      {(["name", "system", "image"] as const)
        .filter((field) => !sheet.isBlueprint || field !== "system")
        .map((field) => (
          <div key={field}>
            <Field
              label={
                { name: "Name", system: "System", image: "Image URL" }[field]
              }
            >
              <Input
                className={
                  "h-10 " +
                  (field === "image" && warning
                    ? "border-amber-400 focus-visible:border-amber-400"
                    : "")
                }
                ref={(node) => {
                  if (
                    node &&
                    !timers.current.has(field) &&
                    document.activeElement !== node
                  )
                    node.value = sheet[field] ?? "";
                }}
                onFocus={(e) => {
                  bases.current.set(field, e.currentTarget.value);
                }}
                onBlur={(e) => {
                  if (!timers.current.has(field))
                    e.currentTarget.value = sheet[field] ?? "";
                }}
                defaultValue={sheet[field] ?? ""}
                readOnly={!write}
                aria-invalid={empty[field]}
                onChange={(e) => {
                  const value = e.target.value.trim();
                  const invalid = field !== "image" && !value;
                  setEmpty((prev) => ({ ...prev, [field]: invalid }));
                  clearTimeout(timers.current.get(field));
                  timers.current.delete(field);
                  if (invalid) return;
                  const form = new FormData();
                  form.set("action", "metadata");
                  form.set(
                    "original",
                    bases.current.get(field) ?? sheet[field] ?? "",
                  );
                  form.set("field", field);
                  form.set(field, value);
                  timers.current.set(
                    field,
                    setTimeout(() => {
                      if (field === "image") {
                        setImage(value);
                        setBad("");
                      }
                      timers.current.delete(field);
                      bases.current.set(field, value);
                      save(form);
                    }, 300),
                  );
                }}
              />
            </Field>
            {empty[field] && (
              <p className="text-destructive">This field cannot be empty.</p>
            )}
          </div>
        ))}
      {warning ? (
        <p className="text-amber-300">
          Invalid URL or image unavailable. This does not prevent saving.
        </p>
      ) : (
        image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={image}
            src={image}
            alt={sheet.name}
            referrerPolicy="no-referrer"
            className="mx-auto max-h-[50vh] max-w-full rounded-lg object-contain"
            onError={() => setBad(image)}
          />
        )
      )}
    </div>
  );
}
