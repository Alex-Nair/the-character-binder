"use client";
import { useRef, useState } from "react";
import { parameters } from "@/lib/binderscript/parameters.mjs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "./editor";

function ListField({ name }: { name: string }) {
  const [entries, setEntries] = useState<number[]>([]);
  const next = useRef(0);
  return (
    <fieldset className="space-y-2">
      <legend>{name} · List</legend>
      {entries.map((id, i) => (
        <div className="flex gap-2" key={id}>
          <Input
            aria-label={name + " item " + (i + 1)}
            name={"param." + name}
            maxLength={8192}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => setEntries(entries.filter((k) => k !== id))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={entries.length >= 512}
        onClick={() => setEntries([...entries, next.current++])}
      >
        Add item
      </Button>
    </fieldset>
  );
}
export function EventInputs({
  source,
  test,
}: {
  source: string;
  test?: boolean;
}) {
  const { params, error } = parameters(source);
  if (error) return <p className="text-destructive">{error}</p>;
  if (!params.length)
    return <p>{test ? "Test" : "Execute"} this event with no parameters?</p>;
  return params.map(({ name, type }) => {
    const key = "param." + name;
    if (type === "list") return <ListField key={key} name={name} />;
    if (type === "boolean")
      return (
        <Field key={key} label={name}>
          <select name={key} className="rounded-lg border bg-background p-2">
            <option value="false">False</option>
            <option value="true">True</option>
          </select>
        </Field>
      );
    return (
      <Field key={key} label={name}>
        <Input
          type={type === "number" ? "number" : "text"}
          name={key}
          required={type === "number"}
          step="any"
          maxLength={8192}
        />
      </Field>
    );
  });
}
