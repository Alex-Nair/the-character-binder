import type { PointerEvent as ReactPointerEvent } from "react";

export function startDrag(
  event: ReactPointerEvent<HTMLElement>,
  name: string,
  source: number,
  scope: number | "blueprint-section" | "blueprint-category",
  drop: (destination: number) => void,
) {
  if (event.button !== 0 || !event.isPrimary || event.defaultPrevented) return;
  const handle = event.currentTarget;
  const card = handle.closest<HTMLElement>("[data-element]");
  if (!card) return;
  const { pointerId, clientX: startX, clientY: startY } = event;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let x = startX, y = startY, frame = 0;
  let target: HTMLElement | null = null;
  const preview = document.createElement("div");
  preview.textContent = name;
  preview.className = "pointer-events-none fixed top-0 left-0 z-50 max-w-[65vw] truncate rounded-lg border border-primary bg-card px-4 py-3 font-semibold shadow-xl";
  handle.setPointerCapture(pointerId);
  const field = scope === "blueprint-category" ? "category" : "section";

  function highlight(next: HTMLElement | null) {
    if (next === target) return;
    target?.classList.remove("ring-2", "ring-primary");
    target = next;
    target?.classList.add("ring-2", "ring-primary");
  }
  function update() {
    const container = document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-${field}]`);
    highlight(container && (typeof scope !== "number" || container.dataset.category === String(scope)) &&
      container.dataset[field] !== String(source) ? container : null);
    preview.style.transform = `translate(${Math.max(0, Math.min(x + 12, innerWidth - preview.offsetWidth))}px, ${Math.max(0,y - 54)}px)`;
  }
  function tick() {
    if (!handle.isConnected) return cancel();
    if (y < 48) window.scrollBy(0, -10);
    else if (y > innerHeight - 48) window.scrollBy(0, 10);
    update();
    frame = requestAnimationFrame(tick);
  }
  function lift() {
    if (controller.signal.aborted || preview.isConnected) return;
    card?.classList.add("opacity-40");
    document.body.append(preview);
    tick();
  }
  const hold = setTimeout(lift, 240);
  function cancel() {
    controller.abort();
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    highlight(null);
    card?.classList.remove("opacity-40");
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    if (!preview.isConnected) return;
    preview.remove();
    // A captured pointer can still generate a click on the details trigger.
    const suppress = (e: MouseEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    handle.addEventListener("click", suppress, true);
    setTimeout(() => handle.removeEventListener("click", suppress, true), 0);
  }
  window.addEventListener("pointermove", e => {
    if (e.pointerId !== pointerId) return;
    if (e.buttons !== 1) return cancel();
    x = e.clientX;
    y = e.clientY;
    if (Math.hypot(x - startX, y - startY) >= 5) lift();
  }, options);
  window.addEventListener("pointerup", e => {
    if (e.pointerId !== pointerId) return;
    x = e.clientX;
    y = e.clientY;
    if (preview.isConnected) update();
    const destination = target?.dataset[field];
    cancel();
    if (destination && handle.isConnected) drop(Number(destination));
  }, options);
  window.addEventListener("pointerdown", cancel, options);
  window.addEventListener("pointercancel", cancel, options);
  window.addEventListener("blur", cancel, options);
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") cancel();
  }, options);
  handle.addEventListener("lostpointercapture", cancel, options);
}
