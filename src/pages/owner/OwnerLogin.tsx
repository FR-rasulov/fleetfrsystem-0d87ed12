import { useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Shield, Loader2, Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";

export default function OwnerLogin() {
  const { login, securityStep, submitSecurityWord, cancelSecurityStep, changePassword, isAuthenticated, mustChangePassword, loading: authLoading } = useOwnerAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [word, setWord] = useState("");
  const [confirmWord, setConfirmWord] = useState("");
  const [showWord, setShowWord] = useState(false);

  // If already authenticated, redirect to dashboard
  if (authLoading) return null;
  if (isAuthenticated) {
    return <Navigate to="/owner/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Please enter username and password");
      return;
    }
    setBusy(true);
    const result = await login(username.trim(), password);
    setBusy(false);

    if (result.error) setError(result.error);
    else setPassword("");
  };

  const handleSecurityWord = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!word.trim()) {
      setError("Please enter your security word");
      return;
    }
    if (securityStep === "setup" && word !== confirmWord) {
      setError("Security words do not match");
      return;
    }
    setBusy(true);
    const res = await submitSecurityWord(word);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      setWord("");
      setConfirmWord("");
    } else if (!res.mustChangePassword) {
      navigate("/owner/dashboard", { replace: true });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    const res = await changePassword(newPassword);
    setBusy(false);
    if (res.error) setError(res.error);
    else navigate("/owner/dashboard", { replace: true });
  };

  // Second step: personal security word.
  if (securityStep) {
    const isSetup = securityStep === "setup";
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm relative">
          <div className="flex flex-col items-center mb-8">
            <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center mb-4">
              <Lock className="h-7 w-7 text-emerald-400" />
            </div>
            <h1 className="text-xl font-semibold text-white/90 tracking-tight">
              {isSetup ? "Create your security word" : "Enter your security word"}
            </h1>
            <p className="text-sm text-white/40 mt-1.5 text-center">
              {isSetup
                ? "For better protection, create a secret word, phrase or code. You will need it every time you sign in."
                : "For better protection, confirm it's you with your secret security word."}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl p-6 shadow-2xl shadow-black/40">
            <form onSubmit={handleSecurityWord} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="owner-security-word" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                  Security word
                </label>
                <div className="relative">
                  <button type="button" onClick={() => setShowWord(!showWord)} aria-label={showWord ? "Hide security word" : "Show security word"} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/40" tabIndex={-1}>
                    {showWord ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <input id="owner-security-word" type={showWord ? "text" : "password"} value={word} onChange={(e) => setWord(e.target.value)} placeholder={isSetup ? "At least 4 characters" : "Your security word"} autoComplete="off" autoFocus className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all pr-10" />
                </div>
              </div>
              {isSetup && (
                <div className="space-y-1.5">
                  <label htmlFor="owner-security-word-confirm" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                    Repeat security word
                  </label>
                  <input id="owner-security-word-confirm" type={showWord ? "text" : "password"} value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} autoComplete="off" className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all" />
                </div>
              )}
              {error && (
                <p className="text-xs text-red-400/80 bg-red-500/5 border border-red-500/10 rounded-lg px-3 py-2">{error}</p>
              )}
              <button type="submit" disabled={busy} className="w-full h-10 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 text-white text-sm font-medium hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 transition-all duration-200 flex items-center justify-center">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : isSetup ? "Save and continue" : "Continue"}
              </button>
              <button type="button" onClick={() => { cancelSecurityStep(); setError(""); setWord(""); setConfirmWord(""); }} className="w-full text-xs text-white/30 hover:text-white/50">
                Back to sign in
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    );
  }

  // Provisioning password still in place: nothing is reachable until it is replaced.
  if (mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm relative"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center mb-4">
              <BrandLogo fallbackIcon={Shield} className="h-7 w-7 object-contain" iconClassName="h-7 w-7 text-emerald-400" />
            </div>
            <h1 className="text-xl font-semibold text-white/90 tracking-tight">Choose a new password</h1>
            <p className="text-sm text-white/40 mt-1.5 text-center">
              Your temporary password must be replaced before you can use the Owner Portal.
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl p-6 shadow-2xl shadow-black/40">
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="owner-new-password" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                  New password
                </label>
                <input
                  id="owner-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 12 characters"
                  autoComplete="new-password"
                  autoFocus
                  className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="owner-confirm-password" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                  Confirm password
                </label>
                <input
                  id="owner-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all"
                />
              </div>

              {error && (
                <p className="text-xs text-red-400/80 bg-red-500/5 border border-red-500/10 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 text-white text-sm font-medium hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 transition-all duration-200 flex items-center justify-center"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save password"}
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center px-4">
      {/* Subtle grid background */}
      <div className="fixed inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:64px_64px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="w-full max-w-sm relative"
      >
        {/* Logo / Header */}
        <div className="flex flex-col items-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center mb-4">
            <BrandLogo fallbackIcon={Shield} className="h-7 w-7 object-contain" iconClassName="h-7 w-7 text-emerald-400" />
          </div>
          <h1 className="text-xl font-semibold text-white/90 tracking-tight">Owner Portal</h1>
          <p className="text-sm text-white/40 mt-1.5">{branding.name} administrative access</p>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl p-6 shadow-2xl shadow-black/40">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="owner-username" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                Username
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/20" />
                <input
                  id="owner-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  autoComplete="username"
                  autoFocus
                  className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg pl-10 pr-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="owner-password" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
                Password
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/40 transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                <input
                  id="owner-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="w-full h-10 bg-white/[0.04] border border-white/[0.08] rounded-lg pl-3 pr-10 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all"
                />
              </div>
            </div>

            {error && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-xs text-red-400/80 bg-red-500/5 border border-red-500/10 rounded-lg px-3 py-2"
              >
                {error}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-10 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 text-white text-sm font-medium hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-lg shadow-emerald-900/20 flex items-center justify-center"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Sign in"
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-white/20 mt-6">
          Authorized personnel only &middot; {branding.name} Owner Portal
        </p>
      </motion.div>
    </div>
  );
}
