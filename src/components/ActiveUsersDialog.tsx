import { useState, useEffect } from "react";
import { Car, Users, Circle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { formatNameWithDept } from "@/lib/utils";

interface ActiveUsersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: "drivers" | "passengers";
}

interface ActiveUser {
  id: string;
  full_name: string;
  department: string | null;
}

const ActiveUsersDialog = ({ open, onOpenChange, type }: ActiveUsersDialogProps) => {
  const [users, setUsers] = useState<ActiveUser[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      fetchActiveUsers();
    }
  }, [open, type]);

  const fetchActiveUsers = async () => {
    setLoading(true);
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, department")
      .eq("is_driver_mode", type === "drivers")
      .gte("last_seen", fifteenMinsAgo)
      .order("last_seen", { ascending: false });

    if (!error && data) {
      setUsers(data);
    }
    setLoading(false);
  };

  const title = type === "drivers" ? "Available Drivers" : "Waiting Passengers";
  const Icon = type === "drivers" ? Car : Users;
  const emptyMessage = type === "drivers" 
    ? "No drivers are currently online" 
    : "No passengers are currently waiting";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {loading ? (
            <div className="text-center py-8 text-muted-foreground">
              Loading...
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {emptyMessage}
            </div>
          ) : (
            users.map((user) => (
              <div
                key={user.id}
                className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
              >
                <Avatar className="h-10 w-10">
                  <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                    {user.full_name?.charAt(0)?.toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground truncate">
                    {formatNameWithDept(user.full_name, user.department)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Circle className="h-2.5 w-2.5 fill-green-500 text-green-500" />
                  <span className="text-xs text-green-600 font-medium">Online</span>
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ActiveUsersDialog;
