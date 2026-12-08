import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Send, X, Reply } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { format, isToday, isYesterday, differenceInDays } from "date-fns";
import { useUnseenMessages } from "@/hooks/useUnseenMessages";
import { motion, AnimatePresence, useMotionValue, useTransform, PanInfo } from "framer-motion";
import { LongPressEmojiPicker, MessageReactions } from "@/components/EmojiReactionPicker";
import { formatNameWithDept } from "@/lib/utils";
interface Message {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles: {
    full_name: string;
    department: string | null;
  };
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
  userId: string;
  userName: string;
  messages: Message[];
  isMyMessage: boolean;
}
interface SwipeableMessageProps {
  message: Message;
  isMyMessage: boolean;
  isFirst: boolean;
  isLast: boolean;
  msgIndex: number;
  onReply: (message: Message) => void;
  formatChatTime: (dateString: string) => string;
  reactions: ReactionBadge[];
  onReact: (messageId: string, emoji: string) => void;
}
const SWIPE_THRESHOLD = 60;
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
  return <div className="relative overflow-visible">
      {/* Reply icon that appears on swipe */}
      <motion.div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-8 flex items-center justify-center w-6 h-6 rounded-full bg-primary/20" style={{
      opacity: replyIconOpacity,
      scale: replyIconScale
    }}>
        <Reply className="h-3.5 w-3.5 text-primary" />
      </motion.div>
      
      <LongPressEmojiPicker onSelect={handleToggleReaction} isMyMessage={isMyMessage}>
        <motion.div style={{
        x
      }} drag="x" dragConstraints={{
        left: 0,
        right: 0
      }} dragElastic={{
        left: 0,
        right: 0.5
      }} onDragEnd={handleDragEnd} initial={{
        opacity: 0,
        x: isMyMessage ? 20 : -20
      }} animate={{
        opacity: 1,
        x: 0
      }} transition={{
        delay: msgIndex * 0.05
      }} className={`
            relative px-3 py-2 w-fit cursor-grab active:cursor-grabbing select-none
            ${msgIndex > 0 ? "mt-0.5" : ""}
            ${isMyMessage ? `bg-primary text-primary-foreground shadow-md
                 ${isFirst && isLast ? "rounded-2xl rounded-tr-md" : ""}
                 ${isFirst && !isLast ? "rounded-2xl rounded-tr-md rounded-br-md" : ""}
                 ${!isFirst && isLast ? "rounded-2xl rounded-tr-md" : ""}
                 ${!isFirst && !isLast ? "rounded-2xl rounded-r-md" : ""}
                ` : `bg-card text-card-foreground shadow-sm border border-border/50
                 ${isFirst && isLast ? "rounded-2xl rounded-tl-md" : ""}
                 ${isFirst && !isLast ? "rounded-2xl rounded-tl-md rounded-bl-md" : ""}
                 ${!isFirst && isLast ? "rounded-2xl rounded-tl-md" : ""}
                 ${!isFirst && !isLast ? "rounded-2xl rounded-l-md" : ""}
                `}
          `}>
          <p className="text-sm break-words whitespace-pre-wrap leading-relaxed">
            {message.content}
          </p>
          {isLast && <div className={`flex items-center justify-end gap-1 mt-1`}>
              <p className={`text-[10px] ${isMyMessage ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                {formatChatTime(message.created_at)}
              </p>
            </div>}
        </motion.div>
      </LongPressEmojiPicker>
      
      {/* Reactions row - outside the bubble */}
      {reactions.length > 0 && <div className={`flex items-center gap-1 mt-0.5 ${isMyMessage ? "justify-end" : "justify-start"}`}>
          <MessageReactions reactions={reactions} onToggle={handleToggleReaction} isMyMessage={isMyMessage} />
        </div>}
    </div>;
};
interface TypingUser {
  id: string;
  name: string;
}
const CommunityChat = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [currentProfileId, setCurrentProfileId] = useState<string | null>(null);
  const [currentProfileName, setCurrentProfileName] = useState<string>("");
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [messageReactions, setMessageReactions] = useState<MessageReaction[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();
  const {
    toast
  } = useToast();
  const {
    markAsSeen
  } = useUnseenMessages();
  const handleReply = useCallback((message: Message) => {
    setReplyingTo(message);
    inputRef.current?.focus();
  }, []);

  // Mark messages as seen when entering chat
  useEffect(() => {
    markAsSeen();
  }, [markAsSeen]);
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  };

  // Fetch message reactions
  const fetchReactions = useCallback(async () => {
    const {
      data
    } = await supabase.from("message_reactions").select("message_id, user_id, emoji");
    if (data) {
      setMessageReactions(data as MessageReaction[]);
    }
  }, []);

  // Get reactions for a specific message
  const getMessageReactions = useCallback((messageId: string): ReactionBadge[] => {
    const msgReactions = messageReactions.filter(r => r.message_id === messageId);
    const emojiCounts: Record<string, {
      count: number;
      hasReacted: boolean;
    }> = {};
    msgReactions.forEach(r => {
      if (!emojiCounts[r.emoji]) {
        emojiCounts[r.emoji] = {
          count: 0,
          hasReacted: false
        };
      }
      emojiCounts[r.emoji].count++;
      if (r.user_id === currentProfileId) {
        emojiCounts[r.emoji].hasReacted = true;
      }
    });
    return Object.entries(emojiCounts).map(([emoji, {
      count,
      hasReacted
    }]) => ({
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
      await supabase.from("message_reactions").delete()
        .eq("message_id", messageId)
        .eq("user_id", currentProfileId);
      setMessageReactions(prev => 
        prev.filter(r => !(r.message_id === messageId && r.user_id === currentProfileId))
      );
    } else {
      // Delete any existing reaction from this user on this message first
      if (existingReaction) {
        await supabase.from("message_reactions").delete()
          .eq("message_id", messageId)
          .eq("user_id", currentProfileId);
      }
      
      // Add new reaction
      const { error } = await supabase.from("message_reactions").insert({
        message_id: messageId,
        user_id: currentProfileId,
        emoji
      });
      
      if (!error) {
        setMessageReactions(prev => [
          ...prev.filter(r => !(r.message_id === messageId && r.user_id === currentProfileId)),
          { message_id: messageId, user_id: currentProfileId, emoji }
        ]);
      }
    }
  }, [currentProfileId, messageReactions]);
  useEffect(() => {
    fetchCurrentProfile();
    fetchMessages();

    // Set up realtime subscription for messages
    const messagesChannel = supabase.channel("global-chat").on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "global_messages"
    }, async payload => {
      const newMsg = payload.new as Omit<Message, "profiles">;
      // Fetch sender profile from restricted view
      const { data: profile } = await supabase
        .from("chat_sender_profiles")
        .select("id, full_name, department")
        .eq("id", newMsg.user_id)
        .maybeSingle();
      const messageWithProfile = {
        ...newMsg,
        profiles: profile ? { full_name: profile.full_name, department: profile.department } : { full_name: "Unknown", department: null },
      };
      setMessages(prev => prev.some(m => m.id === newMsg.id) ? prev : [...prev, messageWithProfile as Message]);
    }).subscribe();

    // Set up realtime subscription for reactions
    const reactionsChannel = supabase.channel("message-reactions").on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "message_reactions"
    }, () => {
      fetchReactions();
    }).subscribe();
    return () => {
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(reactionsChannel);
    };
  }, [fetchReactions]);

  // Fetch reactions after we have profile
  useEffect(() => {
    if (currentProfileId) {
      fetchReactions();
    }
  }, [currentProfileId, fetchReactions]);
  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  const fetchCurrentProfile = async () => {
    const {
      data: {
        user
      }
    } = await supabase.auth.getUser();
    if (user) {
      const {
        data: profile
      } = await supabase.from("profiles").select("id, full_name").eq("user_id", user.id).maybeSingle();
      if (profile) {
        setCurrentProfileId(profile.id);
        setCurrentProfileName(profile.full_name || "");
      }
    }
  };

  // Set up typing presence channel
  useEffect(() => {
    if (!currentProfileId || !currentProfileName) return;
    const channel = supabase.channel("typing-presence", {
      config: {
        presence: {
          key: currentProfileId
        }
      }
    });
    channel.on("presence", {
      event: "sync"
    }, () => {
      const state = channel.presenceState<{isTyping:boolean; name:string}>();
      const users: TypingUser[] = [];

      // Count all online users
      const totalOnline = Object.keys(state).length;
      setOnlineCount(totalOnline);
      Object.entries(state).forEach(([key, presences]) => {
        if (key !== currentProfileId) {
          const presence = presences[0];
          if (presence?.isTyping) {
            users.push({
              id: key,
              name: presence.name
            });
          }
        }
      });
      setTypingUsers(users);
    }).subscribe(async status => {
      if (status === "SUBSCRIBED") {
        await channel.track({
          isTyping: false,
          name: currentProfileName
        });
      }
    });
    typingChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentProfileId, currentProfileName]);

  // Handle typing indicator
  const handleTyping = useCallback(() => {
    if (!typingChannelRef.current || !currentProfileName) return;

    // Update presence to show typing
    typingChannelRef.current.track({
      isTyping: true,
      name: currentProfileName
    });

    // Clear existing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Stop typing after 2 seconds of inactivity
    typingTimeoutRef.current = setTimeout(() => {
      typingChannelRef.current?.track({
        isTyping: false,
        name: currentProfileName
      });
    }, 2000);
  }, [currentProfileName]);

  // Stop typing when message is sent
  const stopTyping = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    typingChannelRef.current?.track({
      isTyping: false,
      name: currentProfileName
    });
  }, [currentProfileName]);
  const fetchMessages = async () => {
    // Fetch messages
    const { data: msgData, error: msgError } = await supabase
      .from("global_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(100);

    if (msgError) {
      console.error("Error fetching messages:", msgError);
      toast({
        title: "Error",
        description: "Failed to load messages",
        variant: "destructive",
      });
      setLoading(false);
      return;
    }

    // Fetch sender profiles from restricted view (no phone exposed)
    const userIds = [...new Set((msgData || []).map((m) => m.user_id))];
    const { data: profiles } = userIds.length
      ? await supabase
          .from("chat_sender_profiles")
          .select("id, full_name, department")
          .in("id", userIds)
      : { data: [] };

    const profileMap = new Map(
      (profiles || []).map((p) => [p.id, { full_name: p.full_name, department: p.department }])
    );

    const messagesWithProfiles = (msgData || []).map((m) => ({
      ...m,
      profiles: profileMap.get(m.user_id) || { full_name: "Unknown", department: null },
    }));

    setMessages(messagesWithProfiles as Message[]);
    setLoading(false);
  };
  const cleanupOldMessages = async () => {
    // Delete messages older than 15 days
    await supabase.from("global_messages").delete().lt("created_at", new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString());
  };
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !currentProfileId) return;
    setSending(true);
    stopTyping(); // Stop typing indicator

    // Run cleanup before inserting
    await cleanupOldMessages();
    const messageContent = replyingTo ? `┃ ${replyingTo.profiles?.full_name}: ${replyingTo.content.slice(0, 50)}${replyingTo.content.length > 50 ? '...' : ''}\n\n${newMessage.trim()}` : newMessage.trim();
    const {
      error
    } = await supabase.from("global_messages").insert({
      user_id: currentProfileId,
      content: messageContent
    });
    if (error) {
      console.error("Error sending message:", error);
      toast({
        title: "Error",
        description: "Failed to send message",
        variant: "destructive"
      });
    } else {
      setNewMessage("");
      setReplyingTo(null);
    }
    setSending(false);
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(e as unknown as React.FormEvent);
    }
  };
  const formatChatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const time = format(date, "h:mm a");
    if (isToday(date)) {
      // Today: show time only
      return time;
    } else if (isYesterday(date)) {
      // Yesterday + time
      return `Yesterday, ${time}`;
    } else if (differenceInDays(now, date) < 7) {
      // Within 7 days: day name + time
      return `${format(date, "EEEE")}, ${time}`;
    } else {
      // Older than 7 days: date + time
      return `${format(date, "MMM d")}, ${time}`;
    }
  };

  // Group consecutive messages from the same user
  const groupMessages = (messages: Message[]): MessageGroup[] => {
    const groups: MessageGroup[] = [];
    messages.forEach(message => {
      const isMyMessage = message.user_id === currentProfileId;
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.userId === message.user_id) {
        lastGroup.messages.push(message);
      } else {
        groups.push({
          userId: message.user_id,
          userName: formatNameWithDept(message.profiles?.full_name || "Unknown User", message.profiles?.department),
          messages: [message],
          isMyMessage
        });
      }
    });
    return groups;
  };
  const getInitials = (name: string) => {
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  };
  const messageGroups = groupMessages(messages);
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-muted-foreground text-sm">Loading messages...</span>
        </div>
      </div>;
  }
  return <div className="h-screen flex flex-col bg-gradient-to-b from-muted/30 to-muted/50 overflow-hidden">
      {/* Header */}
      <header className="bg-primary text-primary-foreground px-4 py-3 flex items-center gap-3 shadow-lg sticky top-0 z-10">
        <Button variant="ghost" size="icon" onClick={() => navigate("/")} className="text-primary-foreground hover:bg-primary-foreground/10 rounded-full">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="w-10 h-10 rounded-full bg-primary-foreground/20 flex items-center justify-center">
            <span className="text-sm font-bold">💬</span>
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">MUET LOUNGE</h1>
            <p className="text-xs opacity-80 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full animate-pulse bg-[#00d8db]" />
              {onlineCount} online • Community Chat
            </p>
          </div>
        </div>
      </header>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        {messages.length === 0 ? <motion.div initial={{
        opacity: 0,
        y: 20
      }} animate={{
        opacity: 1,
        y: 0
      }} className="text-center text-muted-foreground py-16">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
              <span className="text-3xl">👋</span>
            </div>
            <p className="font-medium">No messages yet</p>
            <p className="text-sm mt-1">Be the first to start the conversation!</p>
          </motion.div> : <div className="space-y-4">
            <AnimatePresence mode="popLayout">
              {messageGroups.map((group, groupIndex) => <motion.div key={`${group.userId}-${group.messages[0].id}`} initial={{
            opacity: 0,
            y: 20,
            scale: 0.95
          }} animate={{
            opacity: 1,
            y: 0,
            scale: 1
          }} transition={{
            duration: 0.2,
            ease: "easeOut"
          }} className={`flex gap-2 ${group.isMyMessage ? "justify-end" : "justify-start"}`}>
                  {/* Avatar for received messages */}
                  {!group.isMyMessage && <div className="flex-shrink-0 self-start mt-5">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center shadow-sm">
                        <span className="text-[10px] font-bold text-primary-foreground">
                          {getInitials(group.userName)}
                        </span>
                      </div>
                    </div>}

                  {/* Message bubbles */}
                  <div className={`flex flex-col ${group.isMyMessage ? "items-end" : "items-start"} max-w-[75%]`}>
                    {/* Show name only for first message in group (received only) */}
                    {!group.isMyMessage && <span className="text-xs font-semibold text-primary ml-1 mb-1">
                        {group.userName}
                      </span>}
                    
                    {group.messages.map((message, msgIndex) => <SwipeableMessage key={message.id} message={message} isMyMessage={group.isMyMessage} isFirst={msgIndex === 0} isLast={msgIndex === group.messages.length - 1} msgIndex={msgIndex} onReply={handleReply} formatChatTime={formatChatTime} reactions={getMessageReactions(message.id)} onReact={handleReaction} />)}
                  </div>

                  {/* Spacer for sent messages (to balance avatar space) */}
                  {group.isMyMessage && <div className="w-8 flex-shrink-0" />}
                </motion.div>)}
            </AnimatePresence>
          </div>}

        {/* Typing Indicator */}
        <AnimatePresence>
          {typingUsers.length > 0 && <motion.div initial={{
          opacity: 0,
          y: 10
        }} animate={{
          opacity: 1,
          y: 0
        }} exit={{
          opacity: 0,
          y: 10
        }} className="flex items-center gap-2 px-3 py-2">
              <div className="flex items-center gap-1">
                <motion.span className="w-2 h-2 bg-primary/60 rounded-full" animate={{
              scale: [1, 1.2, 1]
            }} transition={{
              duration: 0.6,
              repeat: Infinity,
              delay: 0
            }} />
                <motion.span className="w-2 h-2 bg-primary/60 rounded-full" animate={{
              scale: [1, 1.2, 1]
            }} transition={{
              duration: 0.6,
              repeat: Infinity,
              delay: 0.2
            }} />
                <motion.span className="w-2 h-2 bg-primary/60 rounded-full" animate={{
              scale: [1, 1.2, 1]
            }} transition={{
              duration: 0.6,
              repeat: Infinity,
              delay: 0.4
            }} />
              </div>
              <span className="text-xs text-muted-foreground">
                {typingUsers.length === 1 ? `${typingUsers[0].name} is typing...` : typingUsers.length === 2 ? `${typingUsers[0].name} and ${typingUsers[1].name} are typing...` : `${typingUsers[0].name} and ${typingUsers.length - 1} others are typing...`}
              </span>
            </motion.div>}
        </AnimatePresence>

        <div ref={messagesEndRef} className="h-4" />
      </div>

      {/* Floating Input Area */}
      <div className="sticky bottom-0 p-3 pb-4">
        {/* Reply Preview */}
        <AnimatePresence>
          {replyingTo && <motion.div initial={{
          opacity: 0,
          y: 10,
          height: 0
        }} animate={{
          opacity: 1,
          y: 0,
          height: "auto"
        }} exit={{
          opacity: 0,
          y: 10,
          height: 0
        }} className="mb-2 mx-1">
              <div className="flex items-center gap-2 bg-muted/80 backdrop-blur-sm rounded-xl px-3 py-2 border-l-4 border-primary">
                <Reply className="h-4 w-4 text-primary flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-primary truncate">
                    {replyingTo.profiles?.full_name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {replyingTo.content}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6 rounded-full hover:bg-destructive/10" onClick={() => setReplyingTo(null)}>
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            </motion.div>}
        </AnimatePresence>

        <form onSubmit={handleSendMessage} className="flex items-end gap-2 bg-card/95 backdrop-blur-lg rounded-2xl shadow-lg border border-border/50 p-2">
          <textarea ref={inputRef} value={newMessage} onChange={e => {
          setNewMessage(e.target.value);
          handleTyping();
        }} onKeyDown={handleKeyDown} placeholder={replyingTo ? "Type your reply..." : "Type a message..."} rows={1} className="flex-1 resize-none bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none max-h-32 overflow-y-auto" style={{
          minHeight: "40px"
        }} disabled={sending} />
          <Button type="submit" size="icon" className={`rounded-full h-10 w-10 flex-shrink-0 transition-all duration-200 ${newMessage.trim() ? "bg-primary hover:bg-primary/90 shadow-md" : "bg-muted text-muted-foreground cursor-not-allowed"}`} disabled={sending || !newMessage.trim()}>
            <Send className={`h-5 w-5 ${newMessage.trim() ? "" : "opacity-50"}`} />
          </Button>
        </form>
      </div>
    </div>;
};
export default CommunityChat;