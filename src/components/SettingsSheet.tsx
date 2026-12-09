import { getPublicErrorMessage } from "@/lib/errorUtils";
import { sendOtp, verifyOtp, otpMessage } from "@/lib/otp";
import { useOtpTimer } from "@/hooks/useOtpTimer";
import { useState, useEffect } from "react";
import { Settings, User, Phone, Building, Users, Lock, Eye, EyeOff, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const DEPARTMENTS = [
  "Architecture",
  "Artificial Intelligence",
  "Biomedical Engineering",
  "Business Administration",
  "Chemical Engineering",
  "City & Regional Planning",
  "Civil Engineering",
  "Computer Science",
  "Computer Systems Engineering",
  "Cyber Security",
  "Electrical Engineering",
  "Electronic Engineering",
  "Environmental Engineering",
  "Industrial Engineering & Management",
  "Mechanical Engineering",
  "Mechatronics Engineering",
  "Metallurgy & Materials Engineering",
  "Mining Engineering",
  "Petroleum & Natural Gas Engineering",
  "Software Engineering",
  "Telecommunication Engineering",
  "Textile Engineering",
  "USPCAS-E (Energy)",
  "USPCAS-W (Water)",
  "IICT",
  "ORIC",
  "Other",
];

interface SettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profileId: string | null;
  userEmail: string | null;
}

interface ProfileData {
  full_name: string;
  phone: string;
  department: string | null;
  gender: string | null;
  full_name_updated_at: string | null;
  phone_updated_at: string | null;
  department_updated_at: string | null;
  gender_updated_at: string | null;
}

const SettingsSheet = ({ open, onOpenChange, profileId, userEmail }: SettingsSheetProps) => {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  
  // Edit states
  const [editingField, setEditingField] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [department, setDepartment] = useState("");
  const [gender, setGender] = useState("");
  
  // Password change dialog
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  
  // Forgot password flow
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otp, setOtp] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [forgotPasswordLoading, setForgotPasswordLoading] = useState(false);

  // Delete account states
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteOtpSent, setDeleteOtpSent] = useState(false);
  const [deleteOtp, setDeleteOtp] = useState("");
  const resetTimer = useOtpTimer(showOtpInput);
  const deleteTimer = useOtpTimer(deleteOtpSent);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    if (open && profileId) {
      fetchProfile();
    }
  }, [open, profileId]);

  useEffect(() => {
    if (userEmail) {
      setForgotPasswordEmail(userEmail);
    }
  }, [userEmail]);

  const fetchProfile = async () => {
    if (!profileId) return;
    
    const { data, error } = await supabase
      .from("profiles")
      .select("full_name, phone, department, gender, full_name_updated_at, phone_updated_at, department_updated_at, gender_updated_at")
      .eq("id", profileId)
      .maybeSingle();

    if (data) {
      setProfile(data);
      setFullName(data.full_name);
      setPhone(data.phone);
      setDepartment(data.department || "");
      setGender(data.gender || "");
    }
  };

  const canEdit = (fieldUpdatedAt: string | null): boolean => {
    if (!fieldUpdatedAt) return true;
    const lastUpdate = new Date(fieldUpdatedAt);
    const now = new Date();
    const hoursDiff = (now.getTime() - lastUpdate.getTime()) / (1000 * 60 * 60);
    return hoursDiff >= 24;
  };

  const getTimeRemaining = (fieldUpdatedAt: string | null): string => {
    if (!fieldUpdatedAt) return "";
    const lastUpdate = new Date(fieldUpdatedAt);
    const nextAllowed = new Date(lastUpdate.getTime() + 24 * 60 * 60 * 1000);
    const now = new Date();
    const diffMs = nextAllowed.getTime() - now.getTime();
    
    if (diffMs <= 0) return "";
    
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  };

  const handleSaveField = async (field: string) => {
    if (!profileId) return;
    setLoading(true);

    try {
      let updateData: Record<string, unknown> = {};
      const now = new Date().toISOString();

      switch (field) {
        case "full_name":
          if (!fullName.trim()) {
            toast.error("Full name cannot be empty");
            return;
          }
          updateData = { full_name: fullName.trim(), full_name_updated_at: now };
          break;
        case "phone":
          if (phone.length !== 11) {
            toast.error("Phone number must be exactly 11 digits");
            return;
          }
          updateData = { phone, phone_updated_at: now };
          break;
        case "department":
          updateData = { department, department_updated_at: now };
          break;
        case "gender":
          updateData = { gender: gender.toLowerCase(), gender_updated_at: now };
          break;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updateData)
        .eq("id", profileId);

      if (error) throw error;

      toast.success(`${field.replace("_", " ")} updated successfully!`);
      setEditingField(null);
      await fetchProfile();
    } catch (error) {
      toast.error(getPublicErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!oldPassword || !newPassword) {
      toast.error("Please fill in both password fields");
      return;
    }

    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }

    setPasswordLoading(true);
    try {
      // First verify old password by signing in
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: userEmail || "",
        password: oldPassword,
      });

      if (signInError) {
        toast.error("Old password is incorrect");
        return;
      }

      // Update password
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) throw updateError;

      toast.success("Password changed successfully!");
      setPasswordDialogOpen(false);
      setOldPassword("");
      setNewPassword("");
    } catch (error) {
      toast.error(getPublicErrorMessage(error));
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleForgotPasswordSendOtp = async () => {
    setForgotPasswordLoading(true);
    try {
      resetTimer.start(await sendOtp(forgotPasswordEmail, "reset"));
      setOtp("");
      setShowOtpInput(true);
      toast.success("Verification code sent to your email!");
    } catch (error) {
      resetTimer.onError(error);
      toast.error(otpMessage(error));
    } finally {
      setForgotPasswordLoading(false);
    }
  };

  const handleForgotPasswordVerify = async () => {
    if (otp.length !== 6) {
      toast.error("Please enter the 6-digit verification code");
      return;
    }

    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      toast.error("Passwords don't match");
      return;
    }

    setForgotPasswordLoading(true);
    try {
      await verifyOtp({email:forgotPasswordEmail, otp, password:forgotNewPassword, action:"reset"});
      toast.success("Password reset successfully!");
      setShowForgotPassword(false);
      setShowOtpInput(false);
      setOtp("");
      setForgotNewPassword("");
      setForgotConfirmPassword("");
      setPasswordDialogOpen(false);
    } catch (error) {
      resetTimer.onError(error);
      toast.error(otpMessage(error));
    } finally {
      setForgotPasswordLoading(false);
    }
  };

  const resetPasswordDialog = () => {
    setPasswordDialogOpen(false);
    setShowForgotPassword(false);
    setShowOtpInput(false);
    setOldPassword("");
    setNewPassword("");
    setOtp("");
    setForgotNewPassword("");
    setForgotConfirmPassword("");
  };

  const handleDeleteSendOtp = async () => {
    if (!userEmail) return;
    
    setDeleteLoading(true);
    try {
      deleteTimer.start(await sendOtp(userEmail,"delete"));
      setDeleteOtp("");
      setDeleteOtpSent(true);
      toast.success("Verification code sent to your email!");
    } catch (error) {
      deleteTimer.onError(error);
      toast.error(otpMessage(error));
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeleteVerify = async () => {
    if (deleteOtp.length !== 6) {
      toast.error("Please enter the 6-digit verification code");
      return;
    }

    setDeleteLoading(true);
    try {
      await verifyOtp({email:userEmail, otp:deleteOtp, action:"delete"});
      toast.success("Account deleted successfully. Goodbye!");
      
      // Sign out the user
      await supabase.auth.signOut();
      
      // Close dialogs
      setDeleteDialogOpen(false);
      onOpenChange(false);
    } catch (error) {
      deleteTimer.onError(error);
      toast.error(otpMessage(error));
    } finally {
      setDeleteLoading(false);
    }
  };

  const resetDeleteDialog = () => {
    setDeleteDialogOpen(false);
    setDeleteOtpSent(false);
    setDeleteOtp("");
  };

  if (!profile) return null;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="page-sheet flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="page-sheet-heading border-b border-border">
            <SheetTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              Settings
            </SheetTitle>
          </SheetHeader>

          <div className="page-sheet-body min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain">
            {/* Full Name */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  Full Name
                </Label>
                {!canEdit(profile.full_name_updated_at) && (
                  <span className="text-xs text-muted-foreground">
                    Wait {getTimeRemaining(profile.full_name_updated_at)}
                  </span>
                )}
              </div>
              {editingField === "full_name" ? (
                <div className="flex gap-2">
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter full name"
                  />
                  <Button size="sm" onClick={() => handleSaveField("full_name")} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingField(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{profile.full_name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit full name"
                    onClick={() => setEditingField("full_name")}
                    disabled={!canEdit(profile.full_name_updated_at)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </div>

            {/* Phone */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <Phone className="h-4 w-4" />
                  Phone Number
                </Label>
                {!canEdit(profile.phone_updated_at) && (
                  <span className="text-xs text-muted-foreground">
                    Wait {getTimeRemaining(profile.phone_updated_at)}
                  </span>
                )}
              </div>
              {editingField === "phone" ? (
                <div className="flex gap-2">
                  <Input
                    value={phone}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, "").slice(0, 11);
                      setPhone(value);
                    }}
                    placeholder="03XX-XXXXXXX"
                    maxLength={11}
                  />
                  <Button size="sm" onClick={() => handleSaveField("phone")} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingField(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{profile.phone}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit phone number"
                    onClick={() => setEditingField("phone")}
                    disabled={!canEdit(profile.phone_updated_at)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </div>

            {/* Department */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <Building className="h-4 w-4" />
                  Department
                </Label>
                {!canEdit(profile.department_updated_at) && (
                  <span className="text-xs text-muted-foreground">
                    Wait {getTimeRemaining(profile.department_updated_at)}
                  </span>
                )}
              </div>
              {editingField === "department" ? (
                <div className="flex gap-2">
                  <Select value={department} onValueChange={setDepartment}>
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Select department" />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map((dept) => (
                        <SelectItem key={dept} value={dept}>
                          {dept}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" onClick={() => handleSaveField("department")} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingField(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg">
                  <span>{profile.department || "Not set"}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit department"
                    onClick={() => setEditingField("department")}
                    disabled={!canEdit(profile.department_updated_at)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </div>

            {/* Gender */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Gender
                </Label>
                {!canEdit(profile.gender_updated_at) && (
                  <span className="text-xs text-muted-foreground">
                    Wait {getTimeRemaining(profile.gender_updated_at)}
                  </span>
                )}
              </div>
              {editingField === "gender" ? (
                <div className="flex gap-2">
                  <Select value={gender} onValueChange={setGender}>
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button size="sm" onClick={() => handleSaveField("gender")} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingField(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg">
                  <span>{profile.gender || "Not set"}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit gender"
                    onClick={() => setEditingField("gender")}
                    disabled={!canEdit(profile.gender_updated_at)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </div>

            {/* Password */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Lock className="h-4 w-4" />
                Password
              </Label>
              <div className="flex items-center justify-between gap-2 p-3 bg-muted/50 rounded-lg">
                <span>••••••••</span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Change password"
                  onClick={() => setPasswordDialogOpen(true)}
                >
                  Change
                </Button>
              </div>
            </div>

            {/* Divider */}
            <div className="border-t border-border my-4" />

            {/* Delete Account */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-destructive">
                <Trash2 className="h-4 w-4" />
                Delete Account
              </Label>
              <p className="text-sm text-muted-foreground">
                Permanently delete your account and all associated data. This action cannot be undone.
              </p>
              <Button
                variant="destructive"
                className="w-full"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete My Account
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Password Change Dialog */}
      <Dialog open={passwordDialogOpen} onOpenChange={resetPasswordDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {showForgotPassword ? "Reset Password" : "Change Password"}
            </DialogTitle>
            <DialogDescription>
              {showForgotPassword 
                ? "Enter your verification code and new password"
                : "Enter your old and new password"}
            </DialogDescription>
          </DialogHeader>

          {!showForgotPassword ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Old Password</Label>
                <div className="relative">
                  <Input
                    className="pr-12"
                    type={showOldPassword ? "text" : "password"}
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    placeholder="Enter old password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOldPassword(!showOldPassword)}
                    aria-label={showOldPassword ? "Hide old password" : "Show old password"}
                    className="password-toggle"
                  >
                    {showOldPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>New Password</Label>
                <div className="relative">
                  <Input
                    className="pr-12"
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    className="password-toggle"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                className="w-full"
                onClick={handlePasswordChange}
                disabled={passwordLoading}
              >
                {passwordLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : null}
                Change Password
              </Button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-sm text-primary hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {!showOtpInput ? (
                <>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input
                      type="email"
                      value={forgotPasswordEmail}
                      onChange={(e) => setForgotPasswordEmail(e.target.value)}
                      placeholder="Enter your email"
                      disabled
                    />
                  </div>

                  <Button
                    className="w-full"
                    onClick={handleForgotPasswordSendOtp}
                    disabled={forgotPasswordLoading}
                  >
                    {forgotPasswordLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : null}
                    Send Verification Code
                  </Button>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label>Verification Code</Label>
                    <Input
                      inputMode="numeric" autoComplete="one-time-code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="Enter 6-digit code"
                      maxLength={6}
                      className="text-center text-lg tracking-widest"
                    />
                    <button type="button" onClick={handleForgotPasswordSendOtp}
                      disabled={forgotPasswordLoading || resetTimer.resendIn > 0}
                      className="text-sm text-primary disabled:text-muted-foreground">
                      {resetTimer.resendIn ? `Resend in ${resetTimer.resendIn}s` : "Resend code"}
                    </button>
                    {!resetTimer.remaining && <p role="alert">Code expired. Request a new code.</p>}
                  </div>

                  <div className="space-y-2">
                    <Label>New Password</Label>
                    <div className="relative">
                      <Input
                        className="pr-12"
                        type={showForgotNewPassword ? "text" : "password"}
                        value={forgotNewPassword}
                        onChange={(e) => setForgotNewPassword(e.target.value)}
                        placeholder="Enter new password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                        aria-label={showForgotNewPassword ? "Hide new password" : "Show new password"}
                        className="password-toggle"
                      >
                        {showForgotNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Confirm New Password</Label>
                    <div className="relative">
                      <Input
                        className="pr-12"
                        type={showForgotConfirmPassword ? "text" : "password"}
                        value={forgotConfirmPassword}
                        onChange={(e) => setForgotConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                        aria-label={showForgotConfirmPassword ? "Hide password confirmation" : "Show password confirmation"}
                        className="password-toggle"
                      >
                        {showForgotConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    onClick={handleForgotPasswordVerify}
                    disabled={forgotPasswordLoading || !resetTimer.remaining || otp.length !== 6}
                  >
                    {forgotPasswordLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : null}
                    Reset Password
                  </Button>
                </>
              )}

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(false);
                    setShowOtpInput(false);
                    setOtp("");
                    setForgotNewPassword("");
                    setForgotConfirmPassword("");
                  }}
                  className="text-sm text-muted-foreground hover:underline"
                >
                  Back to Change Password
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Account Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={resetDeleteDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Delete Account
            </DialogTitle>
            <DialogDescription>
              {!deleteOtpSent 
                ? "This will permanently delete your account and all your data. This action cannot be undone."
                : "Enter the verification code sent to your email to confirm deletion."}
            </DialogDescription>
          </DialogHeader>

          {!deleteOtpSent ? (
            <div className="space-y-4">
              <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                <p className="text-sm text-destructive font-medium">Warning:</p>
                <ul className="text-sm text-muted-foreground mt-2 space-y-1 list-disc list-inside">
                  <li>All your rides will be deleted</li>
                  <li>All your messages will be deleted</li>
                  <li>All your bids will be deleted</li>
                  <li>Your profile information will be removed</li>
                </ul>
              </div>

              <Button
                variant="destructive"
                className="w-full"
                onClick={handleDeleteSendOtp}
                disabled={deleteLoading}
              >
                {deleteLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Trash2 className="h-4 w-4 mr-2" />
                )}
                Send Verification Code
              </Button>

              <Button
                variant="outline"
                className="w-full"
                onClick={resetDeleteDialog}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Verification Code</Label>
                <Input
                  inputMode="numeric" autoComplete="one-time-code"
                      value={deleteOtp}
                  onChange={(e) => setDeleteOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  maxLength={6}
                  className="text-center text-lg tracking-widest"
                />
                    <button type="button" onClick={handleDeleteSendOtp}
                      disabled={deleteLoading || deleteTimer.resendIn > 0}
                      className="text-sm text-primary disabled:text-muted-foreground">
                      {deleteTimer.resendIn ? `Resend in ${deleteTimer.resendIn}s` : "Resend code"}
                    </button>
                    {!deleteTimer.remaining && <p role="alert">Code expired. Request a new code.</p>}
              </div>

              <Button
                variant="destructive"
                className="w-full"
                onClick={handleDeleteVerify}
                disabled={deleteLoading || !deleteTimer.remaining || deleteOtp.length !== 6}
              >
                {deleteLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Trash2 className="h-4 w-4 mr-2" />
                )}
                Confirm Delete Account
              </Button>

              <Button
                variant="outline"
                className="w-full"
                onClick={resetDeleteDialog}
              >
                Cancel
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SettingsSheet;
