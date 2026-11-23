import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ownerCall, OWNER_TOKEN_KEY } from "@/lib/ownerApi";
import { notifyBrandingChanged } from "@/lib/brandingEvents";

const OWNER_ID_KEY = "fleetops_owner_id";
const OWNER_USERNAME_KEY = "fleetops_owner_username";

const OWNER_MUST_CHANGE_KEY = "fleetops_owner_must_change";
const OWNER_COMPANY_ID_KEY = "fleetops_owner_company_id";
const OWNER_COMPANY_NAME_KEY = "fleetops_owner_company_name";
const OWNER_COMPANY_SLUG_KEY = "fleetops_owner_company_slug";

/** The tenant the signed-in owner is scoped to. */
const ACTIVE_ORGANIZATION_ID_KEY = "active_organization_id";
const ACTIVE_ORGANIZATION_NAME_KEY = "active_organization_name";
const ACTIVE_ORGANIZATION_SLUG_KEY = "active_organization_slug";

interface OwnerCompany {
  id: string;
  name: string;
  slug: string;
}

interface OwnerOrganization {
  id: string;
  name: string;
  slug: string;
  status?: string;
}

interface OwnerLoginResult {
  token: string;
  owner_id: string;
  expires_at: string;
  must_change_password?: boolean;
}

interface OwnerAuthContextValue {
  token: string | null;
  ownerId: string | null;
  username: string | null;
  companyId: string | null;
  companyName: string | null;
  companySlug: string | null;
  /** Tenant resolved from the owner account — every portal view is scoped to it. */
  organizationId: string | null;
  organizationName: string | null;
  organizationSlug: string | null;
  isAuthenticated: boolean;
  /** True while the owner still has to replace a provisioning password. */
  mustChangePassword: boolean;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ error?: string; mustChangePassword?: boolean }>;
  /** "setup" = create a security word, "verify" = enter it; null when not in that step. */
  securityStep: "setup" | "verify" | null;
  submitSecurityWord: (word: string) => Promise<{ error?: string; mustChangePassword?: boolean }>;
  cancelSecurityStep: () => void;
  changePassword: (newPassword: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  verifySession: () => Promise<boolean>;
}

const OwnerAuthContext = createContext<OwnerAuthContextValue | undefined>(undefined);

export function OwnerAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(OWNER_TOKEN_KEY));
  const [ownerId, setOwnerId] = useState<string | null>(() => localStorage.getItem(OWNER_ID_KEY));
  const [username, setUsername] = useState<string | null>(() => localStorage.getItem(OWNER_USERNAME_KEY));
  const [companyId, setCompanyId] = useState<string | null>(() => localStorage.getItem(OWNER_COMPANY_ID_KEY));
  const [companyName, setCompanyName] = useState<string | null>(() => localStorage.getItem(OWNER_COMPANY_NAME_KEY));
  const [companySlug, setCompanySlug] = useState<string | null>(() => localStorage.getItem(OWNER_COMPANY_SLUG_KEY));
  const [organizationId, setOrganizationId] = useState<string | null>(
    () => localStorage.getItem(ACTIVE_ORGANIZATION_ID_KEY),
  );
  const [organizationName, setOrganizationName] = useState<string | null>(
    () => localStorage.getItem(ACTIVE_ORGANIZATION_NAME_KEY),
  );
  const [organizationSlug, setOrganizationSlug] = useState<string | null>(
    () => localStorage.getItem(ACTIVE_ORGANIZATION_SLUG_KEY),
  );
  const [mustChangePassword, setMustChangePassword] = useState(
    () => localStorage.getItem(OWNER_MUST_CHANGE_KEY) === "1",
  );
  const [loading, setLoading] = useState(true);
  // Password was accepted but the security word step is still owed.
  const [pending, setPending] = useState<
    {
      result: OwnerLoginResult;
      username: string;
      step: "setup" | "verify";
      company: OwnerCompany | null;
      organization: OwnerOrganization | null;
    } | null
  >(null);

  const applyCompany = useCallback((company: OwnerCompany | null) => {
    setCompanyId(company?.id ?? null);
    setCompanyName(company?.name ?? null);
    setCompanySlug(company?.slug ?? null);
    try {
      if (company) {
        localStorage.setItem(OWNER_COMPANY_ID_KEY, company.id);
        localStorage.setItem(OWNER_COMPANY_NAME_KEY, company.name);
        localStorage.setItem(OWNER_COMPANY_SLUG_KEY, company.slug);
      } else {
        localStorage.removeItem(OWNER_COMPANY_ID_KEY);
        localStorage.removeItem(OWNER_COMPANY_NAME_KEY);
        localStorage.removeItem(OWNER_COMPANY_SLUG_KEY);
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  const applyOrganization = useCallback((organization: OwnerOrganization | null) => {
    setOrganizationId(organization?.id ?? null);
    setOrganizationName(organization?.name ?? null);
    setOrganizationSlug(organization?.slug ?? null);
    try {
      if (organization) {
        localStorage.setItem(ACTIVE_ORGANIZATION_ID_KEY, organization.id);
        localStorage.setItem(ACTIVE_ORGANIZATION_NAME_KEY, organization.name);
        localStorage.setItem(ACTIVE_ORGANIZATION_SLUG_KEY, organization.slug);
      } else {
        localStorage.removeItem(ACTIVE_ORGANIZATION_ID_KEY);
        localStorage.removeItem(ACTIVE_ORGANIZATION_NAME_KEY);
        localStorage.removeItem(ACTIVE_ORGANIZATION_SLUG_KEY);
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  const clearSession = useCallback(() => {
    // Never serve one owner's cached tenant data to the next session.
    queryClient.removeQueries({ queryKey: ["owner"] });
    localStorage.removeItem(OWNER_TOKEN_KEY);
    localStorage.removeItem(OWNER_ID_KEY);
    localStorage.removeItem(OWNER_USERNAME_KEY);
    localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
    setToken(null);
    setOwnerId(null);
    setUsername(null);
    setMustChangePassword(false);
    applyCompany(null);
    applyOrganization(null);
  }, [applyCompany, applyOrganization, queryClient]);

  const verifySession = useCallback(async (): Promise<boolean> => {
    const storedToken = localStorage.getItem(OWNER_TOKEN_KEY);
    if (!storedToken) return false;

    try {
      const res = await ownerCall<{
        must_change_password?: boolean;
        company?: OwnerCompany | null;
        organization?: OwnerOrganization | null;
      }>("verify");
      const needsChange = res?.must_change_password === true;
      setMustChangePassword(needsChange);
      if (needsChange) localStorage.setItem(OWNER_MUST_CHANGE_KEY, "1");
      else localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
      applyCompany(res?.company ?? null);
      applyOrganization(res?.organization ?? null);
      return true;
    } catch {
      clearSession();
      return false;
    }
  }, [applyCompany, applyOrganization, clearSession]);

  useEffect(() => {
    (async () => {
      if (token) {
        const valid = await verifySession();
        if (!valid) {
          setToken(null);
          setOwnerId(null);
          setUsername(null);
        } else {
          notifyBrandingChanged();
        }
      }
      setLoading(false);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (
    username: string,
    password: string,
  ): Promise<{ error?: string; mustChangePassword?: boolean }> => {
    try {
      const res = await ownerCall<{
        session: OwnerLoginResult;
        security_step?: "setup" | "verify" | null;
        company?: OwnerCompany | null;
        organization?: OwnerOrganization | null;
      }>("login", { username, password });
      const result = res?.session;
      if (!result?.token) return { error: "Invalid username or password" };

      const step =
        res.security_step === "setup" || res.security_step === "verify"
          ? res.security_step
          : null;

      // Password-only accounts (provisioned without a security-word prompt) are
      // signed in straight away.
      if (!step) {
        localStorage.setItem(OWNER_TOKEN_KEY, result.token);
        localStorage.setItem(OWNER_ID_KEY, result.owner_id);
        localStorage.setItem(OWNER_USERNAME_KEY, username);
        setToken(result.token);
        setOwnerId(result.owner_id);
        setUsername(username);
        applyCompany(res.company ?? null);
        applyOrganization(res.organization ?? null);
        const needsChange = result.must_change_password === true;
        setMustChangePassword(needsChange);
        if (needsChange) localStorage.setItem(OWNER_MUST_CHANGE_KEY, "1");
        else localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
        notifyBrandingChanged();
        return { mustChangePassword: needsChange };
      }

      setPending({
        result,
        username,
        step,
        company: res.company ?? null,
        organization: res.organization ?? null,
      });
      return {};
    } catch (err) {
      const msg = String((err as { message?: string })?.message || "");
      if (msg.includes("organization_suspended")) {
        return { error: "This organization is suspended. Contact your provider to restore access." };
      }
      if (msg.includes("too_many_attempts")) return { error: "Too many failed attempts. Try again in 15 minutes." };
      if (msg.includes("invalid_credentials")) return { error: "Invalid username or password" };
      return { error: "Login failed" };
    }
  }, [applyCompany, applyOrganization]);

  const submitSecurityWord = useCallback(async (
    word: string,
  ): Promise<{ error?: string; mustChangePassword?: boolean }> => {
    if (!pending) return { error: "Please sign in again" };
    if (pending.step === "setup" && word.trim().length < 4) {
      return { error: "Use at least 4 characters" };
    }
    try {
      await ownerCall("security_word", { token: pending.result.token, word });
    } catch (err) {
      const msg = String((err as { message?: string })?.message || "");
      if (msg.includes("wrong_word")) return { error: "That security word is not correct" };
      if (msg.includes("word_too_short")) return { error: "Use at least 4 characters" };
      setPending(null);
      return { error: "Sign-in expired or too many wrong tries. Please sign in again." };
    }
    const { result, username: name, company, organization } = pending;
    localStorage.setItem(OWNER_TOKEN_KEY, result.token);
    localStorage.setItem(OWNER_ID_KEY, result.owner_id);
    localStorage.setItem(OWNER_USERNAME_KEY, name);
    setToken(result.token);
    setOwnerId(result.owner_id);
    setUsername(name);
    applyCompany(company);
    applyOrganization(organization);
    const needsChange = result.must_change_password === true;
    setMustChangePassword(needsChange);
    if (needsChange) localStorage.setItem(OWNER_MUST_CHANGE_KEY, "1");
    else localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
    setPending(null);
    notifyBrandingChanged();
    return { mustChangePassword: needsChange };
  }, [pending, applyCompany, applyOrganization]);

  const cancelSecurityStep = useCallback(() => setPending(null), []);

  const changePassword = useCallback(async (newPassword: string): Promise<{ error?: string }> => {
    if (newPassword.length < 12) return { error: "Password must be at least 12 characters" };
    try {
      await ownerCall("change_password", { new_password: newPassword });
      setMustChangePassword(false);
      localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
      return {};
    } catch (err) {
      const msg = String((err as { message?: string })?.message || "");
      if (msg.includes("password_reuse")) return { error: "Choose a password you have not used before" };
      if (msg.includes("password_too_short")) return { error: "Password must be at least 12 characters" };
      return { error: "Could not update the password" };
    }
  }, []);

  const logout = useCallback(async () => {
    const storedToken = localStorage.getItem(OWNER_TOKEN_KEY);
    if (storedToken) {
      try {
        await ownerCall("logout");
      } catch {
        // ignore
      }
    }
    clearSession();
    notifyBrandingChanged();
    toast.success("Signed out");
  }, [clearSession]);

  return (
    <OwnerAuthContext.Provider
      value={{
        token,
        ownerId,
        username,
        companyId,
        companyName,
        companySlug,
        organizationId,
        organizationName,
        organizationSlug,
        isAuthenticated: !!token && !!ownerId && !mustChangePassword,
        mustChangePassword,
        loading,
        login,
        securityStep: pending?.step ?? null,
        submitSecurityWord,
        cancelSecurityStep,
        changePassword,
        logout,
        verifySession,
      }}
    >
      {children}
    </OwnerAuthContext.Provider>
  );
}

export function useOwnerAuth() {
  const ctx = useContext(OwnerAuthContext);
  if (!ctx) throw new Error("useOwnerAuth must be used within OwnerAuthProvider");
  return ctx;
}
