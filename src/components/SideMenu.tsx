import { useState, useEffect } from "react";
import { Menu, User, History, LogOut, Car, Users, Download, Settings, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetClose,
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
            aria-label="Open menu"
            className="text-foreground hover:bg-muted/50"
          >
            <Menu className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex w-[min(21rem,calc(100%_-_2.75rem))] flex-col gap-0 overflow-hidden border-0 bg-card p-0"
        >
          <header className="menu-grid menu-profile bg-primary text-primary-foreground">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-primary-foreground/10">
              <User aria-hidden="true" className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="sr-only">Main menu</SheetTitle>
              <p className="truncate text-base font-semibold leading-tight">{profile?.full_name || "User"}</p>
              <p className="mt-1 text-xs leading-snug [overflow-wrap:anywhere]">{userEmail}</p>
            </div>
            <SheetClose aria-label="Close menu" className="panel-close">
              <X aria-hidden="true" className="h-5 w-5" />
            </SheetClose>
          </header>

          <nav aria-label="Main menu" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
            <button
              onClick={() => {
                setOpen(false);
                setAccountDialogOpen(true);
              }}
              className="menu-grid menu-row hover:bg-accent"
            >
              <User className="h-5 w-5 text-primary" />
              <span className="font-medium">Account Info</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setHistorySheetOpen(true);
              }}
              className="menu-grid menu-row hover:bg-accent"
            >
              <History className="h-5 w-5 text-primary" />
              <span className="font-medium">Ride History</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setActiveDriversOpen(true);
              }}
              className="menu-grid menu-row hover:bg-accent"
            >
              <Car className="h-5 w-5 text-primary" />
              <span className="font-medium">Active Drivers</span>
            </button>

            <button
              onClick={() => {
                setOpen(false);
                setActivePassengersOpen(true);
              }}
              className="menu-grid menu-row hover:bg-accent"
            >
              <Users className="h-5 w-5 text-primary" />
              <span className="font-medium">Active Passengers</span>
            </button>

            {(isInstalled || isIOS || isInstallable) && (
              <button
                onClick={handleInstallClick}
                className="menu-grid menu-row hover:bg-accent"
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
              className="menu-grid menu-row hover:bg-accent"
            >
              <Settings className="h-5 w-5 text-primary" />
              <span className="font-medium">Settings</span>
            </button>
          </nav>
          <footer className="menu-footer shrink-0 border-t border-border">
            <button
              onClick={handleLogout}
              className="menu-grid menu-row text-destructive hover:bg-destructive/10"
            >
              <LogOut className="h-5 w-5" />
              <span className="font-medium">Logout</span>
            </button>
          </footer>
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
