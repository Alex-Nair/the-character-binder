"use client";
import { messages } from "@/lib/messages";

import {
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type SubmitEvent,
} from "react";
import { unstable_rethrow } from "next/navigation";
import { CheckCircle, LogOut, Pencil, Trash2 } from "lucide-react";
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
import { logout } from "@/lib/logout";
import { Verification } from "@/components/verification";
import {
  endSession,
  finishEmail,
  changeAccount,
  type Errors,
  type Operation,
} from "./server";

export function EndSession({ id }: { id: number }) {
  const [message, action, pending] = useActionState(async () => (await endSession(id)) ?? "", "");
  return <form action={action}>
    <button disabled={pending} className="cursor-pointer underline">Sign out this session</button>
    {message && <p role="alert" className="text-destructive">{message}</p>}
  </form>;
}

type Mode = Operation | "logout" | "warning";
const labels = { username: "Username", email: "Email", password: "Password" };
const titles = {
  enable: "Turn on email two-step login?",
  disable: "Turn off email two-step login?",
  username: "Edit username",
  email: "Edit email",
  password: "Edit password",
  logout: "Are you sure you want to log out?",
  warning: "Are you sure you want to delete your account?",
  delete: "Confirm account deletion",
};
const descriptions = {
  enable: "Enter your password to confirm. We will send a code to your account email. Future logins will require a code.",
  disable: "Enter your password to confirm. After email verification, future logins will only require your password.",
  username: "Choose a username with 3 to 100 characters.",
  email:
    "Enter your current password and a new email address of up to 100 characters.",
  password:
    "Use 15 to 256 characters. We check for common and compromised passwords. Changing your password signs you out on other devices.",
  logout: "You can log back in at any time.",
  warning:
    "This permanently deletes your account, characters, blueprints and parties. You cannot undo this.",
  delete: "Enter your username and password to confirm deletion.",
};
const fields = {
  enable: ["current"], disable: ["current"],
  username: ["username"],
  email: ["current", "email"],
  password: ["current", "password"],
  delete: ["username", "current"],
  warning: [],
  logout: [],
} as const;

export default function AccountClient({
  username,
  email,
  mfa,
  children,
}: {
  children: React.ReactNode;
  mfa: boolean;
  username: string;
  email: string;
}) {
  const [challenge, setChallenge] = useState<{
    email: string;
    token: string;
  }>();
  const [mode, setMode] = useState<Mode | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const values = { username, email, password: "*****" };

  // Next.js can hide this route without unmounting it, even across redirects.
  useLayoutEffect(() => {
    function clear() {
      formRef.current?.reset();
      setChallenge(undefined);
      setMode(null);
      setErrors({});
      setNotice("");
      setPending(false);
    }
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  function open(next: Mode | null) {
    setChallenge(undefined);
    setErrors({});
    setNotice("");
    setMode(next);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mode || pending) return;
    if (mode === "warning") return open("delete");
    const data = new FormData(event.currentTarget);
    // Deletion redirects on success, so don't leave credentials in the DOM.
    if (mode === "delete") event.currentTarget.reset();
    setPending(true);
    try {
      if (mode === "logout") return await logout();
      const result = await changeAccount(mode, data);
      if (result.challenge) {
        setChallenge({
          email: mode === "email" ? String(data.get("email")) : email,
          token: result.challenge,
        });
        return;
      }
      if (result.notice) {
        open(null);
        setNotice(result.notice);
        return;
      }
      if (Object.keys(result).length) return setErrors(result);
      setMode(null);
      if (mode in labels) setNotice(labels[mode as keyof typeof labels] + " changed successfully.");
    } catch (error) {
      unstable_rethrow(error);
      setErrors({ form: messages.account });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid flex-1 place-items-center px-5 py-16">
      <Card className="w-full max-w-lg gap-6 p-6 sm:p-8">
        <h1 className="text-center text-3xl font-bold">Account</h1>
        <dl className="divide-y">
          {(["username", "email", "password"] as const).map((key) => (
            <div
              key={key}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4"
            >
              <dt className="text-muted-foreground">{labels[key]}</dt>
              <dd className="col-start-1 text-base font-medium wrap-anywhere">
                {values[key]}
              </dd>
              <dd className="col-start-2 row-span-2 row-start-1">
                <Button
                  variant="ghost"
                  className="text-blue-300"
                  aria-label={"Edit " + key}
                  onClick={() => open(key)}
                >
                  <Pencil /> Edit
                </Button>
              </dd>
            </div>
          ))}
        </dl>
        <label className="flex items-center gap-3 py-2">
          <input type="checkbox" checked={mfa} disabled={pending}
            onChange={() => open(mfa ? "disable" : "enable")} />
          Email two-step login
        </label>
        <p className="text-sm text-muted-foreground">
          Require a six-digit email code after your password. Changing this setting signs out other devices.
        </p>
        {children}
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => open("logout")}
          >
            <LogOut /> Logout
          </Button>
          <Button
            variant="destructive"
            className="h-11"
            onClick={() => open("warning")}
          >
            <Trash2 /> Delete Account
          </Button>
        </div>
      </Card>
      {notice && (
        <div
          role="status"
          className="fixed top-6 right-6 z-50 flex items-center gap-2 rounded-lg border bg-card p-4 text-emerald-300 shadow-lg"
        >
          <CheckCircle size={18} />
          {notice}
        </div>
      )}
      <Dialog
        open={!!mode}
        onOpenChange={(shown) => {
          if (!shown && !pending) open(null);
        }}
      >
        {mode && (
          <DialogContent key={mode} showCloseButton={!pending}>
            <DialogTitle>{titles[mode]}</DialogTitle>
            <DialogDescription>
              {challenge
                ? "Enter the code to confirm this change."
                : descriptions[mode]}
            </DialogDescription>
            {challenge ? (
              <Verification
                email={challenge.email}
                cancel={() => open(null)}
                verify={async (code) => {
                  const data = new FormData();
                  if (mode === "enable" || mode === "disable") data.set("purpose", mode);
                  data.set("challenge", challenge.token);
                  data.set("email", challenge.email);
                  data.set("code", code);
                  const result = await finishEmail(data);
                  if (!result.code) {
                    open(null);
                    setNotice(result.notice ?? (mode === "email" ? "Email changed successfully." : "Two-step login updated."));
                  }
                  return result;
                }}
              />
            ) : (
              <form
                ref={formRef}
                noValidate
                method="post"
                className="space-y-5"
                onSubmit={submit}
              >
                {fields[mode].map((key) => {
                  const secret = key === "password" || key === "current";
                  const label =
                    key === "current"
                      ? "Current password"
                      : mode === "delete"
                        ? "Username"
                        : "New " + key;
                  return (
                    <div key={key}>
                      <label htmlFor={key} className="text-sm font-medium">
                        {label}
                      </label>
                      <Input
                        id={key}
                        name={key}
                        required
                        readOnly={pending}
                        type={
                          secret
                            ? "password"
                            : key === "email"
                              ? "email"
                              : "text"
                        }
                        autoComplete={
                          secret
                            ? key === "current"
                              ? "current-password"
                              : "new-password"
                            : key
                        }
                        className="mt-2 h-11 dark:aria-invalid:border-destructive"
                        aria-invalid={!!errors[key]}
                        aria-describedby={key + "-error"}
                        onChange={() =>
                          setErrors((prev) => ({ ...prev, [key]: undefined }))
                        }
                      />
                      <p
                        id={key + "-error"}
                        aria-live="polite"
                        className="mt-2 text-sm text-destructive empty:hidden"
                      >
                        {errors[key]}
                      </p>
                    </div>
                  );
                })}
                {errors.form && (
                  <p role="alert" className="text-destructive">
                    {errors.form}
                  </p>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => open(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={pending}
                    variant={
                      mode === "warning" || mode === "delete"
                        ? "destructive"
                        : "default"
                    }
                  >
                    {pending
                      ? "Working…"
                      : mode === "warning"
                        ? "Continue"
                        : mode === "delete"
                          ? "Confirm deletion"
                          : mode === "logout"
                            ? "Confirm"
                            : mode === "enable" || mode === "disable" ? "Yes, send code" : "Save changes"}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
