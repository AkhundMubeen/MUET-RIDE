import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Reply, X } from "lucide-react";
import { format, isToday, isYesterday, differenceInDays } from "date-fns";
import { motion, AnimatePresence, useMotionValue, useTransform, PanInfo } from "framer-motion";
import { LongPressEmojiPicker, MessageReactions } from "@/components/EmojiReactionPicker";
import { useUnseenRideChatMessages } from "@/hooks/useUnseenRideChatMessages";

interface ChatMessage {
  id: string;
  message: string;
  sender_id: string;
  created_at: string;
}

interface MessageReaction {
  message_id: string;
  user_id: string;
  emoji: string;
}

interface ReactionBadge {
  emoji: string;
  count: number;
  hasReacted: boolean;
}

interface MessageGroup {
  senderId: string;
  messages: ChatMessage[];
  isMyMessage: boolean;
}

interface RideChatSheetProps {
  isOpen: boolean;
  onClose: () => void;
  rideId: string;
  currentProfileId: string;
  otherPersonName: string;
}

const SWIPE_THRESHOLD = 60;

interface SwipeableMessageProps {
  message: ChatMessage;
  isMyMessage: boolean;
  isFirst: boolean;
  isLast: boolean;
  msgIndex: number;
  onReply: (message: ChatMessage) => void;
  formatChatTime: (dateString: string) => string;
  reactions: ReactionBadge[];
  onReact: (messageId: string, emoji: string) => void;
}

const SwipeableMessage = ({
  message,
  isMyMessage,
  isFirst,
  isLast,
  msgIndex,
  onReply,
  formatChatTime,
  reactions,
  onReact
}: SwipeableMessageProps) => {
  const x = useMotionValue(0);
  const replyIconOpacity = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const replyIconScale = useTransform(x, [0, SWIPE_THRESHOLD], [0.5, 1]);

  const handleDragEnd = useCallback((_: unknown, info: PanInfo) => {
    if (info.offset.x >= SWIPE_THRESHOLD) {
      onReply(message);
    }
  }, [message, onReply]);

  const handleToggleReaction = (emoji: string) => {
    onReact(message.id, emoji);
  };

  return (
    <div className="relative overflow-visible">
      {/* Reply icon that appears on swipe */}
      <motion.div
        className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-8 flex items-center justify-center w-6 h-6 rounded-full bg-primary/20"
        style={{ opacity: replyIconOpacity, scale: replyIconScale }}
      >
        <Reply className="h-3.5 w-3.5 text-primary" />
      </motion.div>

      <LongPressEmojiPicker onSelect={handleToggleReaction} isMyMessage={isMyMessage}>
        <motion.div
          style={{ x }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={{ left: 0, right: 0.5 }}
          onDragEnd={handleDragEnd}
          initial={{ opacity: 0, x: isMyMessage ? 20 : -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: msgIndex * 0.03 }}
          className={`
            relative px-3 py-2 w-fit cursor-grab active:cursor-grabbing select-none
            ${msgIndex > 0 ? "mt-0.5" : ""}
            ${isMyMessage
              ? `bg-primary text-primary-foreground shadow-md
                 ${isFirst && isLast ? "rounded-2xl rounded-tr-md" : ""}
                 ${isFirst && !isLast ? "rounded-2xl rounded-tr-md rounded-br-md" : ""}
                 ${!isFirst && isLast ? "rounded-2xl rounded-tr-md" : ""}
                 ${!isFirst && !isLast ? "rounded-2xl rounded-r-md" : ""}
                `
              : `bg-muted text-foreground shadow-sm
                 ${isFirst && isLast ? "rounded-2xl rounded-tl-md" : ""}
                 ${isFirst && !isLast ? "rounded-2xl rounded-tl-md rounded-bl-md" : ""}
                 ${!isFirst && isLast ? "rounded-2xl rounded-tl-md" : ""}
                 ${!isFirst && !isLast ? "rounded-2xl rounded-l-md" : ""}
                `
            }
          `}
        >
          <p className="text-sm break-words whitespace-pre-wrap leading-relaxed">
            {message.message}
          </p>
          {isLast && (
            <div className="flex items-center justify-end gap-1 mt-1">
              <p
                className={`text-[10px] ${
                  isMyMessage
                    ? "text-primary-foreground/70"
                    : "text-muted-foreground"
                }`}
              >
                {formatChatTime(message.created_at)}
              </p>
            </div>
          )}
        </motion.div>
      </LongPressEmojiPicker>

      {/* Reactions row */}
      {reactions.length > 0 && (
        <div className={`flex items-center gap-1 mt-0.5 ${isMyMessage ? "justify-end" : "justify-start"}`}>
          <MessageReactions
            reactions={reactions}
            onToggle={handleToggleReaction}
            isMyMessage={isMyMessage}
          />
        </div>
      )}
    </div>
  );
};

interface TypingUser {
  id: string;
  name: string;
}

const RideChatSheet = ({
  isOpen,
  onClose,
  rideId,
  currentProfileId,
  otherPersonName,
}: RideChatSheetProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [messageReactions, setMessageReactions] = useState<MessageReaction[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Mark messages as seen when chat is open
  const { markAsSeen, markAsClosed } = useUnseenRideChatMessages(rideId, currentProfileId);
  
  useEffect(() => {
    if (isOpen) {
      markAsSeen();
    } else {
      markAsClosed();
    }
  }, [isOpen, markAsSeen, markAsClosed]);

  const handleReply = useCallback((message: ChatMessage) => {
    setReplyingTo(message);
    inputRef.current?.focus();
  }, []);

  const formatChatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const time = format(date, "h:mm a");

    if (isToday(date)) {
      return time;
    } else if (isYesterday(date)) {
      return `Yesterday, ${time}`;
    } else if (differenceInDays(now, date) < 7) {
      return `${format(date, "EEEE")}, ${time}`;
    } else {
      return `${format(date, "MMM d")}, ${time}`;
    }
  };

  // Fetch reactions
  const fetchReactions = useCallback(async () => {
    const messageIds = messages.map(m => m.id);
    if (messageIds.length === 0) return;

    const { data } = await supabase
      .from("ride_chat_reactions")
      .select("message_id, user_id, emoji")
      .in("message_id", messageIds);

    if (data) {
      setMessageReactions(data as MessageReaction[]);
    }
  }, [messages]);

  // Get reactions for a specific message
  const getMessageReactions = useCallback((messageId: string): ReactionBadge[] => {
    const msgReactions = messageReactions.filter(r => r.message_id === messageId);
    const emojiCounts: Record<string, { count: number; hasReacted: boolean }> = {};

    msgReactions.forEach(r => {
      if (!emojiCounts[r.emoji]) {
        emojiCounts[r.emoji] = { count: 0, hasReacted: false };
      }
      emojiCounts[r.emoji].count++;
      if (r.user_id === currentProfileId) {
        emojiCounts[r.emoji].hasReacted = true;
      }
    });

    return Object.entries(emojiCounts).map(([emoji, { count, hasReacted }]) => ({
      emoji,
      count,
      hasReacted
    }));
  }, [messageReactions, currentProfileId]);

  // Toggle reaction on a message
  const handleReaction = useCallback(async (messageId: string, emoji: string) => {
    if (!currentProfileId) return;

    // Check if user already has ANY reaction on this message
    const existingReaction = messageReactions.find(
      r => r.message_id === messageId && r.user_id === currentProfileId
    );

    // If clicking the same emoji, remove it (toggle off)
    if (existingReaction?.emoji === emoji) {
      await supabase
        .from("ride_chat_reactions")
        .delete()
        .eq("message_id", messageId)
        .eq("user_id", currentProfileId);

      setMessageReactions(prev =>
        prev.filter(r => !(r.message_id === messageId && r.user_id === currentProfileId))
      );
    } else {
      // Delete any existing reaction from this user on this message first
      if (existingReaction) {
        await supabase
          .from("ride_chat_reactions")
          .delete()
          .eq("message_id", messageId)
          .eq("user_id", currentProfileId);
      }

      // Add new reaction
      const { error } = await supabase
        .from("ride_chat_reactions")
        .insert({ message_id: messageId, user_id: currentProfileId, emoji });

      if (!error) {
        setMessageReactions(prev => [
          ...prev.filter(r => !(r.message_id === messageId && r.user_id === currentProfileId)),
          { message_id: messageId, user_id: currentProfileId, emoji }
        ]);
      }
    }
  }, [currentProfileId, messageReactions]);

  const fetchMessages = async () => {
    const { data, error } = await supabase
      .from("ride_chat")
      .select("*")
      .eq("ride_id", rideId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error fetching messages:", error);
      return;
    }

    setMessages(data || []);
  };

  useEffect(() => {
    if (isOpen && rideId) {
      fetchMessages();

      // Subscribe to realtime updates for messages
      const messagesChannel = supabase
        .channel(`ride-chat-${rideId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "ride_chat",
            filter: `ride_id=eq.${rideId}`,
          },
          (payload) => {
            const newMsg = payload.new as ChatMessage;
            setMessages((prev) => [...prev, newMsg]);
          }
        )
        .subscribe();

      // Subscribe to realtime updates for reactions
      const reactionsChannel = supabase
        .channel(`ride-chat-reactions-${rideId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "ride_chat_reactions",
          },
          () => {
            fetchReactions();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(messagesChannel);
        supabase.removeChannel(reactionsChannel);
      };
    }
  }, [isOpen, rideId]);

  // Fetch reactions when messages change
  useEffect(() => {
    if (messages.length > 0) {
      fetchReactions();
    }
  }, [messages, fetchReactions]);

  // Set up typing presence channel
  useEffect(() => {
    if (!isOpen || !currentProfileId || !rideId) return;

    const channel = supabase.channel(`ride-typing-${rideId}`, {
      config: { presence: { key: currentProfileId } }
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{isTyping:boolean; name:string}>();
        const users: TypingUser[] = [];

        Object.entries(state).forEach(([key, presences]) => {
          if (key !== currentProfileId) {
            const presence = presences[0];
            if (presence?.isTyping) {
              users.push({ id: key, name: presence.name || otherPersonName });
            }
          }
        });

        setTypingUsers(users);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ isTyping: false, name: otherPersonName });
        }
      });

    typingChannelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOpen, currentProfileId, rideId, otherPersonName]);

  // Handle typing indicator
  const handleTyping = useCallback(() => {
    if (!typingChannelRef.current) return;

    typingChannelRef.current.track({ isTyping: true, name: otherPersonName });

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      typingChannelRef.current?.track({ isTyping: false, name: otherPersonName });
    }, 2000);
  }, [otherPersonName]);

  const stopTyping = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    typingChannelRef.current?.track({ isTyping: false, name: otherPersonName });
  }, [otherPersonName]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!newMessage.trim() || sending) return;

    setSending(true);
    stopTyping();

    const messageContent = replyingTo
      ? `┃ Reply: ${replyingTo.message.slice(0, 50)}${replyingTo.message.length > 50 ? '...' : ''}\n\n${newMessage.trim()}`
      : newMessage.trim();

    try {
      const { error } = await supabase.from("ride_chat").insert({
        ride_id: rideId,
        sender_id: currentProfileId,
        message: messageContent,
      });

      if (error) throw error;

      setNewMessage("");
      setReplyingTo(null);
    } catch (error) {
      console.error("Error sending message:", error);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Group consecutive messages from the same sender
  const groupMessages = (messages: ChatMessage[]): MessageGroup[] => {
    const groups: MessageGroup[] = [];

    messages.forEach((message) => {
      const isMyMessage = message.sender_id === currentProfileId;
      const lastGroup = groups[groups.length - 1];

      if (lastGroup && lastGroup.senderId === message.sender_id) {
        lastGroup.messages.push(message);
      } else {
        groups.push({
          senderId: message.sender_id,
          messages: [message],
          isMyMessage,
        });
      }
    });

    return groups;
  };

  const messageGroups = groupMessages(messages);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="h-[75vh] rounded-t-3xl flex flex-col">
        <SheetHeader className="pb-3 border-b border-border shrink-0">
          <SheetTitle className="text-foreground flex items-center gap-2">
            <span>Chat with {otherPersonName}</span>
            {typingUsers.length > 0 && (
              <span className="text-xs font-normal text-muted-foreground animate-pulse">
                typing...
              </span>
            )}
          </SheetTitle>
        </SheetHeader>

        <div className="flex flex-col flex-1 min-h-0">
          {/* Messages area */}
          <ScrollArea className="flex-1 py-3" ref={scrollRef}>
            <div className="space-y-3 px-1">
              {messages.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-center py-8 text-muted-foreground"
                >
                  <p className="text-2xl mb-2">💬</p>
                  <p className="text-sm">No messages yet</p>
                  <p className="text-xs">Start the conversation!</p>
                </motion.div>
              ) : (
                <AnimatePresence mode="popLayout">
                  {messageGroups.map((group) => (
                    <motion.div
                      key={`${group.senderId}-${group.messages[0].id}`}
                      initial={{ opacity: 0, y: 20, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className={`flex gap-2 ${group.isMyMessage ? "justify-end" : "justify-start"}`}
                    >
                      <div className={`flex flex-col ${group.isMyMessage ? "items-end" : "items-start"} max-w-[75%]`}>
                        {group.messages.map((message, msgIndex) => (
                          <SwipeableMessage
                            key={message.id}
                            message={message}
                            isMyMessage={group.isMyMessage}
                            isFirst={msgIndex === 0}
                            isLast={msgIndex === group.messages.length - 1}
                            msgIndex={msgIndex}
                            onReply={handleReply}
                            formatChatTime={formatChatTime}
                            reactions={getMessageReactions(message.id)}
                            onReact={handleReaction}
                          />
                        ))}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}

              {/* Typing Indicator */}
              <AnimatePresence>
                {typingUsers.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="flex items-center gap-2 px-1"
                  >
                    <div className="flex items-center gap-1 bg-muted rounded-full px-3 py-1.5">
                      <motion.span
                        className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                        animate={{ scale: [1, 1.3, 1] }}
                        transition={{ duration: 0.6, repeat: Infinity, delay: 0 }}
                      />
                      <motion.span
                        className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                        animate={{ scale: [1, 1.3, 1] }}
                        transition={{ duration: 0.6, repeat: Infinity, delay: 0.2 }}
                      />
                      <motion.span
                        className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                        animate={{ scale: [1, 1.3, 1] }}
                        transition={{ duration: 0.6, repeat: Infinity, delay: 0.4 }}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </ScrollArea>

          {/* Reply Preview */}
          <AnimatePresence>
            {replyingTo && (
              <motion.div
                initial={{ opacity: 0, y: 10, height: 0 }}
                animate={{ opacity: 1, y: 0, height: "auto" }}
                exit={{ opacity: 0, y: 10, height: 0 }}
                className="px-1 pb-2 shrink-0"
              >
                <div className="flex items-center gap-2 bg-muted/80 rounded-xl px-3 py-2 border-l-4 border-primary">
                  <Reply className="h-4 w-4 text-primary flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground truncate">
                      {replyingTo.message}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 rounded-full hover:bg-destructive/10"
                    onClick={() => setReplyingTo(null)}
                  >
                    <X className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Input area */}
          <div className="pt-3 border-t border-border flex items-end gap-2 shrink-0">
            <div className="flex-1 bg-muted/50 rounded-xl border border-border/50">
              <textarea
                ref={inputRef}
                placeholder={replyingTo ? "Type your reply..." : "Type a message..."}
                value={newMessage}
                onChange={(e) => {
                  setNewMessage(e.target.value);
                  handleTyping();
                }}
                onKeyDown={handleKeyDown}
                rows={1}
                className="w-full resize-none bg-transparent px-3 py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none max-h-24 overflow-y-auto"
                style={{ minHeight: "42px" }}
                disabled={sending}
              />
            </div>
            <Button
              onClick={handleSend}
              disabled={!newMessage.trim() || sending}
              size="icon"
              className={`rounded-xl shrink-0 h-[42px] w-[42px] transition-all ${
                newMessage.trim()
                  ? "bg-primary hover:bg-primary/90 shadow-md"
                  : "bg-muted text-muted-foreground cursor-not-allowed"
              }`}
            >
              <Send className={`h-4 w-4 ${newMessage.trim() ? "" : "opacity-50"}`} />
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default RideChatSheet;