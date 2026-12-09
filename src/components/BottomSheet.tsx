import { type PointerEvent, type ReactNode, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import chatLobbyIcon from "@/assets/chat-lobby-icon.png";
import { useUnseenMessages } from "@/hooks/useUnseenMessages";

export default function BottomSheet(
  { children }: { children: ReactNode; isDriverMode?: boolean },
) {
  const [expanded, setExpanded] = useState(false);
  const start = useRef<{ id: number; y: number } | null>(null);
  const handledSwipe = useRef(false);
  const navigate = useNavigate();
  const { unseenCount } = useUnseenMessages();

  function begin(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    start.current = { id: e.pointerId, y: e.clientY };
    handledSwipe.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    if (start.current?.id !== e.pointerId) return;
    const distance = start.current.y - e.clientY;
    start.current = null;
    if (Math.abs(distance) >= 24) {
      handledSwipe.current = true;
      setExpanded(distance > 0);
    }
  }
  return (
    <section
      className="ride-sheet"
      aria-label="Ride panel"
      data-expanded={expanded}
    >
      <div className="ride-sheet-bar">
        <button
          type="button"
          className="ride-sheet-handle"
          aria-expanded={expanded}
          aria-controls="ride-panel-content"
          aria-label={expanded ? "Collapse ride panel" : "Expand ride panel"}
          onPointerDown={begin}
          onPointerUp={end}
          onPointerCancel={() => {
            start.current = null;
          }}
          onClick={(e) => {
            if (!handledSwipe.current || e.detail === 0) setExpanded((v) => !v);
            handledSwipe.current = false;
          }}
        >
          <span className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
          <span className="text-xs text-muted-foreground">
            {expanded ? "Show map" : "Expand rides"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => navigate("/chat", { state: { fromRide: true } })}
          className="ride-chat-link"
        >
          <img src={chatLobbyIcon} alt="" width="24" height="24" />
          {unseenCount > 0 && (
            <span className="absolute -left-1 -top-1 rounded-full bg-destructive px-1 text-[10px] text-destructive-foreground">
              {unseenCount > 99 ? "99+" : unseenCount}
            </span>
          )}
          Chat/Lobby
        </button>
      </div>
      <div id="ride-panel-content" className="ride-sheet-content px-4 pb-8">
        {children}
      </div>
    </section>
  );
}
