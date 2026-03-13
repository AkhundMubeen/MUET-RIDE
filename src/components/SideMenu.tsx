import { useState, useEffect } from "react";
import { Menu, User, History, LogOut, Car, Users, Download, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import AccountInfoDialog from "./AccountInfoDialog";
import RideHistorySheet from "./RideHistorySheet";
import ActiveUsersDialog from "./ActiveUsersDialog";
import SettingsSheet from "./SettingsSheet";
import { usePWAInstall } from "@/hooks/usePWAInstall";

interface SideMenuProps {
  profileId: string | null;
  userEmail: string | null;
}

const SideMenu = ({ profileId, userEmail }: SideMenuProps) => {
  const [open, setOpen] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [activeDriversOpen, setActiveDriversOpen] = useState(false);
  const [activePassengersOpen, setActivePassengersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [profile, setProfile] = useState<{
    full_name: string;
    phone: string;
    department: string | null;
    gender: string | null;
  } | null>(null);

  useEffect(() => {
    if (profileId) {
      fetchProfile();
    }
  }, [profileId]);

  const fetchProfile = async () => {
    if (!profileId) return;
    
    const { data } = await supabase
      .from("profiles")
      .select("full_name, phone, department, gender")
      .eq("id", profileId)
      .maybeSingle();

    if (data) {
      setProfile(data);
    }
  };

  const handleInstallClick = async () => {
    setOpen(false);
    
    // Check if already installed
    if (isInstalled) {
      toast.info("App already installed!", {
        description: "You can find it on your home screen.",
      });
      return;
    }

    // Trigger the install prompt
    const result = await promptInstall();
    
    switch (result) {
      case 'accepted':
        toast.success("App installed successfully!");
        break;
      case 'dismissed':
        toast.info("Installation cancelled", {
          description: "You can install anytime from the menu.",
        });
        break;
      case 'ios':
        toast.info("Install on iPhone/iPad", {
          description: "Tap the Share button (box with arrow) at the bottom of Safari, then scroll down and tap 'Add to Home Screen'",
          duration: 8000,
        });
        break;
      case 'unavailable':
        toast.info("Install App", {
          description: "Open your browser menu (⋮) and tap 'Install app' or 'Add to Home Screen'",
          duration: 6000,
        });
        break;
    }
  };

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Failed to logout");
    } else {
      toast.success("Logged out successfully");
      setOpen(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="text-foreground hover:bg-muted/50"
          >
            <Menu className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[280px] p-0">
          <SheetHeader className="p-6 bg-primary text-primary-foreground overflow-hidden">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-14 w-14 shrink-0 rounded-full bg-primary-foreground/20 flex items-center justify-center">
                <User className="h-8 w-8" />
              </div>
              <div className="text-left min-w-0">
                <SheetTitle className="text-primary-foreground font-semibold truncate">
                  {profile?.full_name || "User"}
                </SheetTitle>
                <p className="text-xs text-primary-foreground/80 break-all">
                  {userEmail || ""}
                </p>
              </div>
            </div>
          </SheetHeader>

          <div className="py-4">
            <button
              onClick={() => {
                setOpen(false);
                setAccountDialogOpen(true);
              }}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
            >
              <User className="h-5 w-5 text-primary" />
              <span className="font-medium">Account Info</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setHistorySheetOpen(true);
              }}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
            >
              <History className="h-5 w-5 text-primary" />
              <span className="font-medium">Ride History</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setActiveDriversOpen(true);
              }}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
            >
              <Car className="h-5 w-5 text-primary" />
              <span className="font-medium">Active Drivers</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setActivePassengersOpen(true);
              }}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
            >
              <Users className="h-5 w-5 text-primary" />
              <span className="font-medium">Active Passengers</span>
            </button>

            {(isInstalled || isIOS || isInstallable) && (
              <button
                onClick={handleInstallClick}
                className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
              >
                <Download className="h-5 w-5 text-primary" />
                <span className="font-medium">{isInstalled ? "App Installed" : "Install App"}</span>
              </button>
            )}

            <button
              onClick={() => {
                setOpen(false);
                setSettingsOpen(true);
              }}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-muted/50 transition-colors"
            >
              <Settings className="h-5 w-5 text-primary" />
              <span className="font-medium">Settings</span>
            </button>

            <div className="border-t border-border my-2" />

            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-4 px-6 py-4 hover:bg-destructive/10 transition-colors text-destructive"
            >
              <LogOut className="h-5 w-5" />
              <span className="font-medium">Logout</span>
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <AccountInfoDialog
        open={accountDialogOpen}
        onOpenChange={setAccountDialogOpen}
        profile={profile}
        email={userEmail}
      />

      <RideHistorySheet
        open={historySheetOpen}
        onOpenChange={setHistorySheetOpen}
        profileId={profileId}
      />

      <ActiveUsersDialog
        open={activeDriversOpen}
        onOpenChange={setActiveDriversOpen}
        type="drivers"
      />

      <ActiveUsersDialog
        open={activePassengersOpen}
        onOpenChange={setActivePassengersOpen}
        type="passengers"
      />

      <SettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        profileId={profileId}
        userEmail={userEmail}
      />
    </>
  );
};

export default SideMenu;
