"use client";

import { unstable_rethrow } from "next/navigation";
import {
  useLayoutEffect,
  useRef,
  useState,
  type SubmitEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Field = {
  name: "confirm" | "username" | "email" | "password";
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
  hint?: string;
};

type Errors = Partial<Record<Field["name"], string>>;

export function AuthForm({
  title,
  fields,
  validate,
  children,
  beforeSubmit,
}: {
  title: string;
  fields: Field[];
  validate: (data: FormData) => Promise<Errors>;
  children: ReactNode;
  beforeSubmit?: ReactNode;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");

  const formRef = useRef<HTMLFormElement>(null);

  // Next.js may hide this route and reuse the same input elements later.
  useLayoutEffect(() => {
    const form = formRef.current;
    const clear = () => {
      form?.reset();
      setErrors({});
      setFailure("");
    };
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, []);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setFailure("");
    try {
      const result = await validate(new FormData(form));
      setErrors(result);
      const first = fields.find(({ name }) => result[name]);
      if (first)
        form.querySelector<HTMLInputElement>(`#${first.name}`)?.focus();
    } catch (error) {
      // Successful auth actions redirect by throwing a Next.js navigation signal.
      unstable_rethrow(error);
      setFailure("Could not check your details. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid flex-1 place-items-center px-5 py-16">
      <Card className="w-full max-w-md gap-6 p-6 sm:p-8">
        <h1 className="text-center text-3xl font-bold">{title}</h1>
        <form
          ref={formRef}
          method="post"
          noValidate
          onSubmit={submit}
          className="space-y-5"
        >
          {fields.map(({ name, label, hint, ...input }) => (
            <div key={name}>
              <label htmlFor={name} className="font-medium">
                {label}
              </label>
              <Input
                {...input}
                id={name}
                name={name}
                required
                readOnly={pending}
                className="mt-2 h-11 dark:aria-invalid:border-destructive"
                aria-invalid={!!errors[name]}
                aria-describedby={name + "-message"}
                onChange={() =>
                  setErrors((previous) => ({ ...previous, [name]: undefined }))
                }
              />
              <p
                id={name + "-message"}
                aria-live="polite"
                className={
                  errors[name]
                    ? "mt-2 text-destructive"
                    : "text-muted-foreground not-empty:mt-2"
                }
              >
                {errors[name] || hint}
              </p>
            </div>
          ))}
          {beforeSubmit}
          {failure && (
            <p role="alert" className="text-destructive">
              {failure}
            </p>
          )}
          <Button
            type="submit"
            disabled={pending}
            className="h-11 w-full bg-emerald-400 font-semibold text-emerald-950 hover:bg-emerald-300"
          >
            {pending ? "Checking…" : title}
          </Button>
        </form>
        <p className="text-center text-muted-foreground">{children}</p>
      </Card>
    </div>
  );
}
