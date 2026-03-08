import { ReactNode, useRef, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import chatLobbyIcon from "@/assets/chat-lobby-icon.png";
import { useUnseenMessages } from "@/hooks/useUnseenMessages";

interface BottomSheetProps {
  children: ReactNode;
  isDriverMode?: boolean;
}

const SNAP_HALF = 50;
const SNAP_EXPANDED = 95;
const SWIPE_THRESHOLD = 30;
const HEADER_HEIGHT = 56;

const springConfig = {
  type: "spring" as const,
  stiffness: 300,
  damping: 30,
  mass: 0.8,
};

const BottomSheet = ({ children }: BottomSheetProps) => {
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const { unseenCount } = useUnseenMessages();

  const sheetHeight = useMotionValue(SNAP_HALF);
  const topOffset = useTransform(sheetHeight, (h) => 
    h >= SNAP_EXPANDED ? HEADER_HEIGHT : undefined
  );

  // Animate to target height with spring physics
  const animateToHeight = useCallback((targetHeight: number) => {
    animate(sheetHeight, targetHeight, springConfig);
  }, [sheetHeight]);

  // Update height when expanded state changes
  useEffect(() => {
    animateToHeight(isExpanded ? SNAP_EXPANDED : SNAP_HALF);
  }, [isExpanded, animateToHeight]);

  const handleDragStart = useCallback((clientY: number) => {
    startY.current = clientY;
    setIsDragging(true);
  }, []);

  const handleDragEnd = useCallback((clientY: number) => {
    if (!isDragging) return;
    setIsDragging(false);

    const deltaY = startY.current - clientY;

    if (deltaY > SWIPE_THRESHOLD) {
      setIsExpanded(true);
    } else if (deltaY < -SWIPE_THRESHOLD) {
      setIsExpanded(false);
    }
  }, [isDragging]);

  // Global mouse/touch listeners for drag
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      // Only prevent default on the background, not on interactive elements
      const target = e.target as HTMLElement;
      if (!target.closest('button, a, input, textarea, [role="button"]')) {
        e.preventDefault();
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      handleDragEnd(e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      // Only prevent default on the background, not on interactive elements
      const target = e.target as HTMLElement;
      if (!target.closest('button, a, input, textarea, [role="button"]')) {
        e.preventDefault();
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      handleDragEnd(e.changedTouches[0].clientY);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [isDragging, handleDragEnd]);

  // Scroll boundary handling for content area
  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    let scrollStartY = 0;

    const handleScrollTouchStart = (e: TouchEvent) => {
      scrollStartY = e.touches[0].clientY;
    };

    const handleScrollTouchMove = (e: TouchEvent) => {
      // Don't prevent default on interactive elements
      const target = e.target as HTMLElement;
      if (target.closest('button, a, input, textarea, [role="button"]')) {
        return;
      }

      const { scrollTop, scrollHeight, clientHeight } = scrollEl;
      const isAtTop = scrollTop <= 0;
      const isAtBottom = scrollTop + clientHeight >= scrollHeight;

      if (!isAtTop && !isAtBottom) return;

      const deltaY = e.touches[0].clientY - scrollStartY;

      if ((isAtTop && deltaY > 0) || (isAtBottom && deltaY < 0)) {
        e.preventDefault();
      }
    };

    scrollEl.addEventListener("touchstart", handleScrollTouchStart, { passive: true });
    scrollEl.addEventListener("touchmove", handleScrollTouchMove, { passive: false });

    return () => {
      scrollEl.removeEventListener("touchstart", handleScrollTouchStart);
      scrollEl.removeEventListener("touchmove", handleScrollTouchMove);
    };
  }, []);

  const currentHeight = isExpanded ? SNAP_EXPANDED : SNAP_HALF;

  return (
    <>
      {/* Solid background behind bottom sheet to prevent map flicker */}
      <motion.div 
        className="fixed bottom-0 left-0 right-0 z-[9] bg-card pointer-events-none"
        style={{ height: useTransform(sheetHeight, (h) => `${h}vh`) }}
      />
      <motion.div
        className="fixed bottom-0 left-0 right-0 z-10 bg-card rounded-t-3xl shadow-[0_-5px_20px_rgba(0,0,0,0.15)]"
        style={{ 
          height: useTransform(sheetHeight, (h) => `${h}vh`),
          top: isExpanded ? `${HEADER_HEIGHT}px` : 'auto'
        }}
        initial={false}
        animate={{
          top: isExpanded ? HEADER_HEIGHT : "auto",
        }}
        transition={springConfig}
      >
        {/* Drag Handle */}
        <motion.div
          className="flex items-center justify-between px-4 pt-3 pb-1 cursor-grab active:cursor-grabbing select-none"
          onMouseDown={(e) => handleDragStart(e.clientY)}
          onTouchStart={(e) => handleDragStart(e.touches[0].clientY)}
          whileTap={{ scale: 0.98 }}
        >
          <div className="w-10" />
          <div className="flex flex-col items-center">
            <motion.div 
              className="w-12 h-1.5 bg-muted-foreground/40 rounded-full"
              whileHover={{ backgroundColor: "rgba(156, 163, 175, 0.6)", scale: 1.1 }}
              transition={{ duration: 0.2 }}
            />
            <motion.span 
              className="text-xs text-muted-foreground mt-1.5"
              initial={false}
              animate={{ opacity: 1 }}
              key={isExpanded ? "collapse" : "expand"}
            >
              {isExpanded ? "Swipe down to collapse" : "Swipe up to expand"}
            </motion.span>
          </div>
          <motion.button
            onClick={() => navigate("/chat")}
            className="flex flex-col items-center gap-0.5 text-primary relative"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <div className="relative">
              <img src={chatLobbyIcon} alt="Chat" className="h-6 w-6 object-contain" />
              {unseenCount > 0 && (
                <span className="absolute -top-1 -left-4 min-w-[18px] h-[18px] flex items-center justify-center bg-destructive text-destructive-foreground text-[10px] font-bold rounded-full px-1">
                  {unseenCount > 99 ? "99+" : unseenCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium text-muted-foreground">Chat/Lobby</span>
          </motion.button>
        </motion.div>

        {/* Content */}
        <div
          ref={scrollRef}
          className="px-4 pb-8 overflow-y-auto overscroll-contain"
          style={{
            height: `calc(${currentHeight}vh - 48px)`,
            WebkitOverflowScrolling: "touch",
          }}
        >
          {children}
        </div>
      </motion.div>
    </>
  );
};

export default BottomSheet;
