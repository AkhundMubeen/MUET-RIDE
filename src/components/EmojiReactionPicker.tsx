import { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

const EMOJI_OPTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "👏", "🎉"];

interface LongPressEmojiPickerProps {
  onSelect: (emoji: string) => void;
  children: React.ReactNode;
  isMyMessage: boolean;
}

export const LongPressEmojiPicker = ({ onSelect, children, isMyMessage }: LongPressEmojiPickerProps) => {
  const [showPicker, setShowPicker] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    longPressTimer.current = setTimeout(() => {
      setShowPicker(true);
      // Vibrate for haptic feedback if available
      if (navigator.vibrate) {
        navigator.vibrate(50);
      }
    }, 500); // 500ms long press
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleTouchMove = useCallback(() => {
    // Cancel long press if user moves finger
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleSelect = (emoji: string) => {
    onSelect(emoji);
    setShowPicker(false);
  };

  // Close picker when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowPicker(false);
      }
    };

    if (showPicker) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [showPicker]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
      }
    };
  }, []);

  return (
    <div 
      ref={containerRef}
      className="relative"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchMove={handleTouchMove}
      onMouseDown={handleTouchStart}
      onMouseUp={handleTouchEnd}
      onMouseLeave={handleTouchEnd}
      onContextMenu={(e) => {
        e.preventDefault();
        setShowPicker(true);
      }}
    >
      {children}

      <AnimatePresence>
        {showPicker && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/20 z-40"
              onClick={() => setShowPicker(false)}
            />

            {/* Emoji picker bar */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 10 }}
              transition={{ type: "spring", damping: 25, stiffness: 400 }}
              className={`absolute z-50 ${isMyMessage ? "right-0" : "left-0"} bottom-full mb-2`}
            >
              <div className="flex items-center gap-0.5 bg-popover/95 backdrop-blur-md rounded-full px-2 py-1.5 shadow-xl border border-border/50">
                {EMOJI_OPTIONS.map((emoji, index) => (
                  <motion.button
                    key={emoji}
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ 
                      opacity: 1, 
                      scale: 1,
                      transition: { delay: index * 0.03 }
                    }}
                    whileHover={{ scale: 1.3 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(emoji);
                    }}
                    className="p-1.5 hover:bg-muted rounded-full text-xl transition-colors"
                  >
                    {emoji}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

interface ReactionBadge {
  emoji: string;
  count: number;
  hasReacted: boolean;
}

interface MessageReactionsProps {
  reactions: ReactionBadge[];
  onToggle: (emoji: string) => void;
  isMyMessage: boolean;
}

export const MessageReactions = ({ reactions, onToggle, isMyMessage }: MessageReactionsProps) => {
  if (reactions.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1 mt-1 max-w-full ${isMyMessage ? "justify-end" : "justify-start"}`}>
      <AnimatePresence mode="popLayout">
        {reactions.map(({ emoji, count, hasReacted }) => (
          <motion.button
            key={emoji}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => onToggle(emoji)}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs transition-colors ${
              hasReacted
                ? "bg-primary/20 border border-primary/40"
                : "bg-muted/80 border border-border/50 hover:bg-muted"
            }`}
          >
            <span>{emoji}</span>
            <span className={hasReacted ? "text-primary font-medium" : "text-muted-foreground"}>
              {count}
            </span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
};

// Keep old exports for backwards compatibility but they're deprecated
export const EmojiReactionPicker = LongPressEmojiPicker;
