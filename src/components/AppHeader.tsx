import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import SideMenu from "./SideMenu";
import appLogo from "@/assets/app-logo.png";

interface AppHeaderProps {
  isDriverMode: boolean;
  onModeChange: (isDriver: boolean) => void;
  profileId: string | null;
  userEmail: string | null;
}

const AppHeader = ({ isDriverMode, onModeChange, profileId, userEmail }: AppHeaderProps) => {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-3 bg-card/80 backdrop-blur-md border-b border-border/50">
      <div className="flex items-center gap-3">
        <SideMenu profileId={profileId} userEmail={userEmail} />
        <img src={appLogo} alt="MUET Drive" className="h-9 w-9 object-contain" />
      </div>
      
      <div className="flex items-center gap-3">
        <Label htmlFor="driver-mode" className="text-sm font-medium text-muted-foreground">
          Driver Mode
        </Label>
        <Switch
          id="driver-mode"
          checked={isDriverMode}
          onCheckedChange={onModeChange}
          className="data-[state=checked]:bg-primary"
        />
      </div>
    </header>
  );
};

export default AppHeader;
