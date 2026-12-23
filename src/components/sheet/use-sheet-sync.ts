"use client";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { unstable_rethrow } from "next/navigation";
import type { Sheet } from "@/lib/sheet/data";

export function useSheetSync(
  data: Sheet,
  setData: Dispatch<SetStateAction<Sheet>>,
  close: (value: null) => void,
  poll: (id: number, revision: number, role: string) => Promise<Sheet | null>,
) {
  const [delayed, setDelayed] = useState(false);
  const { id, revision } = data.sheet;
  const role = data.role;
  useEffect(() => {
    let stopped = false,
      pending = false,
      delay = 1000;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      if (!stopped && !document.hidden)
        timer = setTimeout(check, delay + Math.random() * 500);
    }
    async function check() {
      if (stopped || pending || document.hidden) return;
      pending = true;
      clearTimeout(timer);
      try {
        const next = await poll(id, revision, role);
        if (stopped) return;
        delay = 1000;
        setDelayed(false);
        if (next) {
          if (next.role !== role) close(null);
          setData((current) =>
            current.sheet.revision <= next.sheet.revision ? next : current,
          );
        }
      } catch (error) {
        unstable_rethrow(error);
        if (!stopped) {
          setDelayed(true);
          delay = Math.min(delay * 2, 60000);
        }
      } finally {
        pending = false;
        schedule();
      }
    }
    schedule();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
    };
  }, [id, revision, role, setData, close, poll]);
  return delayed;
}
