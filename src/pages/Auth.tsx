import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Building2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/hooks/useAuth";
import { useBranding } from "@/store/BrandingContext";
import { notifyBrandingChanged } from "@/lib/brandingEvents";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import {
  claimCompanyAccess,
  claimOrganizationAccess,
  lookupCompany,
  lookupOrganization,
} from "@/lib/ownerApi";

type CompanyStatus = "idle" | "loading" | "valid" | "missing";
type OrgStatus = "idle" | "loading" | "valid" | "missing" | "suspended";
import {
  JOIN_COMPANY_STORAGE_KEY,
  JOIN_ORG_STORAGE_KEY as JOIN_ORG_KEY,
} from "@/store/BrandingContext";

export default function AuthPage() {
  const { session, loading } = useAuth();
  const { branding, setCompany } = useBranding();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Organization invite links (/auth?org=<slug>) take priority over the legacy
  // carrier-company links (/auth?company=<slug>).
  const orgSlug = searchParams.get("org")?.trim().toLowerCase() || null;
  const companySlug = searchParams.get("company")?.trim().toLowerCase() || null;
  const tenantSlug = orgSlug || companySlug;
  const noOrg = searchParams.get("reason") === "no-org";
  const [orgStatus, setOrgStatus] = useState<OrgStatus>("idle");
  const [orgName, setOrgName] = useState<string | null>(null);

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [companyStatus, setCompanyStatus] = useState<CompanyStatus>("idle");

  // Brand the page for the tenant behind the invite link and remember it so
  // the post-OAuth claim can attach the new account to the right tenant.
  useEffect(() => {
    // An organization link brands the page but must never write the carrier
    // invite key, or the next OAuth claim would attach the worker to a company.
    setCompany(tenantSlug, { remember: !orgSlug });
    try {
      if (orgSlug) {
        localStorage.setItem(JOIN_ORG_KEY, orgSlug);
        localStorage.removeItem(JOIN_COMPANY_STORAGE_KEY);
      } else {
        localStorage.removeItem(JOIN_ORG_KEY);
      }
    } catch {
      // storage unavailable — the claim below still runs for this session
    }

    if (!tenantSlug) {
      setCompanyStatus("idle");
      setOrgStatus("idle");
      return;
    }

    let alive = true;

    if (orgSlug) {
      setOrgStatus("loading");
      lookupOrganization(orgSlug).then((res) => {
        if (!alive) return;
        if (!res.found) {
          setOrgStatus("missing");
          return;
        }
        setOrgName(res.organization?.name ?? null);
        setOrgStatus(res.organization?.status === "active" ? "valid" : "suspended");
      });
    } else {
      setCompanyStatus("loading");
      lookupCompany(companySlug!).then((res) => {
        if (alive) setCompanyStatus(res.found ? "valid" : "missing");
      });
    }

    return () => {
      alive = false;
    };
  }, [tenantSlug, orgSlug, companySlug, setCompany]);

  // Covers the Google OAuth return, where the session exists on mount.
  useEffect(() => {
    if (!session) return;
    void claimOrganizationAccess(orgSlug ?? localStorage.getItem(JOIN_ORG_KEY))
      .catch(() => null)
      .then(() => claimCompanyAccess(companySlug))
      .catch(() => null)
      .then(() => notifyBrandingChanged());
  }, [session?.user?.id, orgSlug, companySlug]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return null;
  if (session) return <Navigate to="/" replace />;

  const finishSignIn = async () => {
    // Tenant first (organizations), then the carrier (legacy links).
    try {
      await claimOrganizationAccess(orgSlug ?? localStorage.getItem(JOIN_ORG_KEY));
    } catch (err) {
      console.warn("organization claim failed", err);
    }
    try {
      await claimCompanyAccess(companySlug);
    } catch (err) {
      // Existing workers may already be attached elsewhere; sign-in still works.
      console.warn("company claim failed", err);
    }
    notifyBrandingChanged();
    navigate("/", { replace: true });
  };

  const handleGoogle = async () => {
    setBusy(true);
    try {
      const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
      if (res.error) {
        toast({ title: "Google sign-in failed", description: String((res.error as { message?: string })?.message ?? res.error), variant: "destructive" });
        setBusy(false);
        return;
      }
      if (res.redirected) return; // browser navigates to Google
      await finishSignIn();
    } catch (err) {
      toast({ title: "Google sign-in failed", description: (err as { message?: string })?.message ?? String(err), variant: "destructive" });
      setBusy(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: name || email.split("@")[0] },
          },
        });
        if (error) throw error;
        if (data.session) {
          await finishSignIn();
        } else {
          toast({ title: "Check your email", description: "Confirm your address to finish signing up." });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await finishSignIn();
      }
    } catch (err) {
      toast({ title: "Authentication failed", description: (err as { message?: string })?.message ?? String(err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async () => {
    if (!email) {
      toast({ title: "Enter your email first", variant: "destructive" });
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      toast({ title: "Reset failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Reset email sent", description: "Check your inbox." });
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-sm"
      >
        <div className="flex items-center gap-2 mb-6 justify-center">
          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center overflow-hidden">
            <BrandLogo className="h-6 w-6 object-contain" iconClassName="h-5 w-5 text-primary" />
          </div>
          <span className="text-lg font-semibold tracking-tight">{branding.name}</span>
        </div>

        {noOrg && (
          <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-center">
            <p className="text-xs text-amber-200">
              This account is not attached to an organization yet. Open the invite link your
              fleet owner sent you, or ask them to approve your access request.
            </p>
          </div>
        )}

        {orgSlug && (
          <div className="mb-4 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-center">
            {orgStatus === "missing" ? (
              <p className="text-xs text-destructive">
                This organization link is invalid. Ask your provider for a new invite link.
              </p>
            ) : orgStatus === "suspended" ? (
              <p className="text-xs text-destructive">
                {orgName ?? "This organization"} is suspended. Contact your provider to restore
                access.
              </p>
            ) : orgStatus === "valid" ? (
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                Joining <span className="font-medium text-foreground">{orgName ?? branding.name}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking organization link…
              </p>
            )}
          </div>
        )}

        {!orgSlug && companySlug && (
          <div className="mb-4 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-center">
            {companyStatus === "missing" ? (
              <p className="text-xs text-destructive">
                This company link is invalid. Sign in to continue with the default workspace.
              </p>
            ) : companyStatus === "valid" ? (
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                Joining <span className="font-medium text-foreground">{branding.name}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking company link…
              </p>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border/60 bg-card/40 backdrop-blur p-5 sm:p-6 shadow-2xl">
          <h1 className="text-xl font-semibold mb-1">Sign in to your workspace</h1>
          <p className="text-sm text-muted-foreground mb-5">Operational control for your fleet.</p>

          <Button
            type="button"
            variant="outline"
            className="w-full mb-4 h-11"
            onClick={handleGoogle}
            disabled={busy || orgStatus === "missing" || orgStatus === "suspended"}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 mr-2" aria-hidden>
              <path fill="#EA4335" d="M12 11v3h5.3c-.2 1.3-1.6 3.8-5.3 3.8-3.2 0-5.8-2.6-5.8-5.8s2.6-5.8 5.8-5.8c1.8 0 3 .8 3.7 1.4l2.5-2.4C16.5 3.5 14.5 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.5-4.8 9.5-7.3 0-.5 0-.9-.1-1.2H12z"/>
            </svg>
            Continue with Google
          </Button>

          <div className="relative my-4 text-center">
            <span className="absolute inset-0 flex items-center"><span className="w-full border-t border-border/60" /></span>
            <span className="relative bg-card/40 px-2 text-[11px] text-muted-foreground">or</span>
          </div>

          <Tabs value={mode} onValueChange={(v) => setMode(v as "signin" | "signup")}>
            <TabsList className="h-11 w-full grid grid-cols-2 p-1 bg-muted/50 rounded-xl border border-border/40 mb-4">
              <TabsTrigger
                value="signin"
                className="h-9 min-h-0 text-xs sm:text-sm font-medium rounded-lg transition-colors data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Sign in
              </TabsTrigger>
              <TabsTrigger
                value="signup"
                className="h-9 min-h-0 text-xs sm:text-sm font-medium rounded-lg transition-colors data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Register
              </TabsTrigger>
            </TabsList>

            <form onSubmit={handleEmail} className="space-y-3">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-xs">Name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="h-11" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs">Email</Label>
                <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="h-11" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs">Password</Label>
                <Input id="password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="h-11" />
              </div>

              <Button
                type="submit"
                className="w-full h-11"
                disabled={
                  busy ||
                  companyStatus === "missing" ||
                  orgStatus === "missing" ||
                  orgStatus === "suspended"
                }
              >
                {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {mode === "signup" ? "Create account" : "Sign in"}
              </Button>

              {mode === "signin" && (
                <button
                  type="button"
                  onClick={handleForgot}
                  className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors mt-2"
                >
                  Forgot password?
                </button>
              )}
            </form>
          </Tabs>
        </div>
      </motion.div>
    </div>
  );
}
