import { sendOtp, verifyOtp, otpMessage } from "@/lib/otp";
import { useOtpTimer } from "@/hooks/useOtpTimer";
import { useState, useEffect } from "react";
import { Eye, EyeOff, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import muetLogo from "@/assets/app-logo.png";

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

interface AuthFormProps {
  onSuccess: () => void;
}

const AuthForm = ({ onSuccess }: AuthFormProps) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [department, setDepartment] = useState("");
  const [gender, setGender] = useState("");
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otp, setOtp] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const timer = useOtpTimer(showOtpInput);
  const timeRemaining = timer.remaining;
  const { toast } = useToast();
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();

  const handleInstallClick = async () => {
    if (isInstalled) {
      toast({
        title: "Already installed",
        description: "MUET Ride is already on your home screen.",
      });
      return;
    }

    const result = await promptInstall();

    switch (result) {
      case "accepted":
        toast({
          title: "App installed!",
          description: "MUET Ride has been added to your home screen.",
        });
        break;
      case "dismissed":
        toast({
          title: "Installation cancelled",
          description: "You can install anytime from your browser menu.",
          duration: 4000,
        });
        break;
      case "ios":
        toast({
          title: "Install on iPhone/iPad",
          description:
            "Tap the Share button (box with arrow), then tap 'Add to Home Screen'.",
          duration: 8000,
        });
        break;
      case "unavailable":
        toast({
          title: "Install prompt not available",
          description:
            "If you dismissed it recently, it may be temporarily hidden. Use your browser menu (⋮) → Install app / Add to Home Screen.",
          duration: 7000,
        });
        break;
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle back button: switch from Sign Up to Sign In instead of closing app
  useEffect(() => {
    if (isSignUp || showOtpInput || isForgotPassword) {
      window.history.pushState({ signUp: true }, "");
    }

    const handlePopState = () => {
      if (showOtpInput) {
        setShowOtpInput(false);
        setOtp("");
        // When going back from OTP to signup, clear email to avoid duplication
        if (isSignUp) {
          setEmail("");
        }
      } else if (isForgotPassword) {
        setIsForgotPassword(false);
      } else if (isSignUp) {
        setIsSignUp(false);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isSignUp, showOtpInput, isForgotPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isSignUp) {
        if (fullName.trim().length < 2 || fullName.trim().length > 100 || !phone || !department || !gender) {
          toast({
            title: "Missing information",
            description: "Please fill in all fields",
            variant: "destructive",
          });
          setLoading(false);
          return;
        }

        if (!/^03\d{9}$/.test(phone)) {
          setPhoneError("Phone number must be exactly 11 digits (03XX-XXXXXXX)");
          setLoading(false);
          return;
        }
        setPhoneError("");

        // Split at '@' to extract only the roll number if they typed the full email
        const cleanId = email.trim().toLowerCase().replace(/@students\.muet\.edu\.pk$/, '');
        const muetPattern = /^\d{2}[a-z]+\d+$/i;
        if (!muetPattern.test(cleanId)) {
          toast({
            title: "Invalid Student ID",
            description: "ID must be: Batch + Dept + RollNo (e.g., 25cse197, 19sw040 etc)",
            variant: "destructive",
          });
          setLoading(false);
          return;
        }
        const fullEmail = `${cleanId}@students.muet.edu.pk`;
        
        const data = await sendOtp(fullEmail, "signup");
        // Case A: User exists AND is verified - stop here
        if (data?.userExists && data?.userConfirmed) {
          toast({
            title: "Account already exists",
            description: "Please log in with your existing credentials.",
          });
          setIsSignUp(false);
          // Use full email for sign-in mode
          setEmail(fullEmail);
          setLoading(false);
          return;
        }

        setPendingEmail(fullEmail);
        setOtp("");
        timer.start(data);
        setShowOtpInput(true);
        toast({
          title: "Verification code sent!",
          description: "Check your MUET Outlook Mail for the 6-digit code.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) throw error;

        toast({
          title: "Welcome back!",
        });
        onSuccess();
      }
    } catch (error) {
      toast({ title: "Could not continue", description: otpMessage(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const normalized = email.trim().toLowerCase();
      const data = await sendOtp(normalized, "reset");
      setPendingEmail(normalized);
      setOtp("");
      setPassword("");
      setConfirmPassword("");
      timer.start(data);
      setShowOtpInput(true);
      toast({title: "Check your MUET inbox", description: "If the address is registered, a six-digit code will arrive shortly."});
    } catch (error) {
      toast({ title: "Could not request code", description: otpMessage(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 6) {
      toast({
        title: "Invalid code",
        description: "Please enter the 6-digit verification code.",
        variant: "destructive",
      });
      return;
    }

    // For password reset, validate passwords
    if (isForgotPassword) {
      if (!password || password.length < 6) {
        toast({
          title: "Invalid password",
          description: "Password must be at least 6 characters.",
          variant: "destructive",
        });
        return;
      }
      if (password !== confirmPassword) {
        toast({
          title: "Passwords don't match",
          description: "Please make sure both passwords are the same.",
          variant: "destructive",
        });
        return;
      }
    }

    setLoading(true);
    try {
      const data = await verifyOtp(isForgotPassword
        ? {action:"reset", email:pendingEmail, otp, password}
        : {action:"signup", email:pendingEmail, otp, password,
            userData:{full_name:fullName.trim(), phone, gender, department}});
      toast({
        title: data.passwordReset ? "Password reset successful!" : data.userExists ? "Account already exists" : "Account created!",
        description: data.userExists ? "Sign in or use Forgot Password to reset your password." : "Sign in with your email and password.",
      });
      setShowOtpInput(false);
      setIsForgotPassword(false);
      setIsSignUp(false);
      setEmail(pendingEmail);
      setPassword("");
      setConfirmPassword("");
      setOtp("");
    } catch (error) {
      toast({ title: "Verification failed", description: otpMessage(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setLoading(true);
    try {
      const data = await sendOtp(pendingEmail, isForgotPassword ? "reset" : "signup");
      timer.start(data);
      setOtp("");
      toast({title:"Check your MUET inbox", description:"Use the latest six-digit code."});
    } catch (error) {
      timer.onError(error);
      toast({title:"Could not resend code", description:otpMessage(error), variant:"destructive"});
    } finally {
      setLoading(false);
    }
  };

  // OTP Verification Screen
  if (showOtpInput) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-card overflow-y-auto z-50">
        <div className="w-full max-w-sm space-y-6 py-8 px-6">
          <div className="text-center">
            <img
              src={muetLogo}
              alt="MUET"
              className="h-20 w-20 mx-auto mb-4 object-contain"
            />
            <h1 className="text-2xl font-bold text-foreground">
              {isForgotPassword ? "Reset Password" : "Verify Your Email"}
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {isForgotPassword ? "If registered, check for a six-digit code at" : "Enter the six-digit code sent to"}
            </p>
            <p className="text-sm font-medium text-primary mt-1">{pendingEmail}</p>
            
            {/* Countdown Timer */}
            {timeRemaining > 0 ? (
              <div className="mt-4 flex items-center justify-center gap-2">
                <div className={`text-lg font-mono font-bold ${timeRemaining <= 60 ? 'text-destructive' : 'text-primary'}`}>
                  {formatTime(timeRemaining)}
                </div>
                <span className="text-xs text-muted-foreground">remaining</span>
              </div>
            ) : (
              <div className="mt-4 text-destructive text-sm font-medium">
                Code expired. Please request a new one.
              </div>
            )}
          </div>

          <div className="flex justify-center">
            <InputOTP
              maxLength={6}
              inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
              aria-label="Verification code"
              value={otp}
              onChange={(value) => setOtp(value)}
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
          </div>

          {isForgotPassword && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter new password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 rounded-xl pr-12"
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-12 rounded-xl pr-12"
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          <Button
            onClick={handleVerifyOtp}
            disabled={loading || !timeRemaining || otp.length !== 6 || (isForgotPassword && (!password || password !== confirmPassword))}
            className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
          >
            {loading ? "Please wait..." : isForgotPassword ? "Reset Password" : "Verify Email"}
          </Button>

          <div className="text-center space-y-2">
            <p className="text-sm text-muted-foreground">
              Didn't receive the code?
            </p>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading || timer.resendIn > 0}
              className="text-primary font-semibold hover:underline text-sm"
            >
              {timer.resendIn ? `Resend in ${timer.resendIn}s` : "Resend Code"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowOtpInput(false);
              setIsForgotPassword(false);
              setOtp("");
              setPassword("");
              setConfirmPassword("");
            }}
            className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            ← Back to {isForgotPassword ? "Sign In" : "Sign Up"}
          </button>
        </div>
      </div>
    );
  }

  // Forgot Password Screen (Step 1: Enter Email)
  if (isForgotPassword) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-card overflow-y-auto z-50">
        <div className="w-full max-w-sm space-y-6 py-8 px-6">
          <div className="text-center">
            <img
              src={muetLogo}
              alt="MUET"
              className="h-20 w-20 mx-auto mb-4 object-contain"
            />
            <h1 className="text-2xl font-bold text-foreground">Forgot Password?</h1>
            <p className="text-sm text-muted-foreground mt-2">
              Enter your email and we'll send you a verification code.
            </p>
          </div>

          <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="resetEmail">Email</Label>
              <Input
                id="resetEmail"
                type="email"
                placeholder="your.email@students.muet.edu.pk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl"
                required
              />
            </div>

            <Button
              type="submit"
              disabled={loading || !email}
              className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
            >
              {loading ? "Sending..." : "Send Verification Code"}
            </Button>
          </form>

          <button
            type="button"
            onClick={() => {
              setIsForgotPassword(false);
              setEmail("");
            }}
            className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            ← Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`fixed inset-0 flex flex-col items-center bg-card overflow-y-auto z-50 ${!isSignUp ? 'justify-center' : ''}`}>
      <div className="w-full max-w-sm space-y-6 py-8 px-6">
        <div className="text-center">
          <img
            src={muetLogo}
            alt="MUET"
            className="h-20 w-20 mx-auto mb-4 object-contain"
          />
          <h1 className="text-3xl font-extrabold text-primary">MUET RIDE</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isSignUp ? "Create your account" : "Sign in to continue"}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignUp && (
            <>
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input
                  id="fullName"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-12 rounded-xl"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="03XX-XXXXXXX"
                  value={phone}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '').slice(0, 11);
                    setPhone(value);
                    if (phoneError) setPhoneError("");
                  }}
                  className={`h-12 rounded-xl ${phoneError ? 'border-destructive' : ''}`}
                  required
                  maxLength={11}
                />
                {phoneError && (
                  <p className="text-xs text-destructive">{phoneError}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="department">Department</Label>
                <Select value={department} onValueChange={setDepartment}>
                  <SelectTrigger id="department" className="h-12 rounded-xl">
                    <SelectValue placeholder="Select your department" />
                  </SelectTrigger>
                  <SelectContent>
                    {DEPARTMENTS.map((dept) => (
                      <SelectItem key={dept} value={dept}>
                        {dept}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="gender">Gender</Label>
                <Select value={gender} onValueChange={setGender}>
                  <SelectTrigger id="gender" className="h-12 rounded-xl">
                    <SelectValue placeholder="Select your gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          <div className="space-y-2">
            <Label htmlFor={isSignUp ? "studentId" : "email"}>{isSignUp ? "Student ID" : "Email"}</Label>
            {isSignUp ? (
              <div className="flex h-12 rounded-xl border border-input bg-background overflow-hidden focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
          
                <Input
                  id="studentId"
                  type="text"
                  placeholder="E.g: 24cse199"
                  value={email}
                  autoComplete="username"
                  onChange={(e) => {
                    const input = e.target.value.trim().toLowerCase();
                    setEmail(input.replace(/@students\.muet\.edu\.pk$/, ""));
                  }}
                className="h-full border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 flex-1"
                required
                />
                
                <div className="flex items-center px-3 bg-muted text-muted-foreground text-sm font-medium border-l border-input whitespace-nowrap">
                  @students.muet.edu.pk
                </div>
              </div>
            ) : (
              <Input
                id="email"
                type="email"
                placeholder="your.email@students.muet.edu.pk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl"
                required
              />
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                placeholder={isSignUp ? "Create password" : "Enter password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 rounded-xl pr-12"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
          >
            {loading ? "Please wait..." : isSignUp ? "Send Verification Code" : "Sign In"}
          </Button>

          {!isSignUp && (
            <button
              type="button"
              disabled={loading}
              onClick={() => { setPassword(""); setIsForgotPassword(true); }}
              className="w-full text-center text-sm text-primary hover:underline"
            >
              Forgot Password?
            </button>
          )}
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              if (loading) return;
              setPassword("");
              setIsSignUp(!isSignUp);
              // Clear email when toggling to avoid partial ID in wrong mode
              setEmail("");
            }}
            className="text-primary font-semibold hover:underline"
          >
            {isSignUp ? "Sign In" : "Sign Up"}
          </button>
        </p>

        {/* PWA Install Button */}
        {!isInstalled && (isIOS || isInstallable) && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors mx-auto py-2 px-4 rounded-lg border border-border/50 hover:border-primary/30 hover:bg-primary/5"
          >
            <Download className="h-4 w-4" />
            <span>Install App</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default AuthForm;
