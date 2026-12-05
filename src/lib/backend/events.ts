"use client";
export function subscribeToChanges(onChange: () => void) {
  let source: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    source?.close();
    if (document.visibilityState === "hidden") return;
    source = new EventSource("/api/events");
    source.onmessage = () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 150);
    };
  };
  connect();
  document.addEventListener("visibilitychange", connect);
  return () => {
    source?.close();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", connect);
  };
}
