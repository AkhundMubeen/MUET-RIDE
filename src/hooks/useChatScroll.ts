import { useLayoutEffect, useRef } from "react";

export function useChatScroll(
  lastId: string | undefined,
  own: boolean,
  visible: boolean,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const last = useRef<string>();
  useLayoutEffect(() => {
    if (!visible) {
      following.current = true;
      last.current = undefined;
      return;
    }
    const el = viewport.current;
    if (
      el && lastId && (following.current || (own && last.current !== lastId))
    ) el.scrollTop = el.scrollHeight;
    last.current = lastId;
  }, [lastId, own, visible]);
  return {
    ref: viewport,
    onScroll() {
      const el = viewport.current;
      if (el) {
        following.current =
          el.scrollHeight - el.scrollTop - el.clientHeight < 64;
      }
    },
  };
}
