import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { toast } from "sonner";
import { ownerCall, OWNER_TOKEN_KEY } from "@/lib/ownerApi";

const OWNER_ID_KEY = "fleetops_owner_id";
const OWNER_USERNAME_KEY = "fleetops_owner_username";

const OWNER_MUST_CHANGE_KEY = "fleetops_owner_must_change";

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
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(OWNER_TOKEN_KEY));
  const [ownerId, setOwnerId] = useState<string | null>(() => localStorage.getItem(OWNER_ID_KEY));
  const [username, setUsername] = useState<string | null>(() => localStorage.getItem(OWNER_USERNAME_KEY));
  const [mustChangePassword, setMustChangePassword] = useState(
    () => localStorage.getItem(OWNER_MUST_CHANGE_KEY) === "1",
  );
  const [loading, setLoading] = useState(true);
  // Password was accepted but the security word step is still owed.
  const [pending, setPending] = useState<
    { result: OwnerLoginResult; username: string; step: "setup" | "verify" } | null
  >(null);

  const verifySession = useCallback(async (): Promise<boolean> => {
    const storedToken = localStorage.getItem(OWNER_TOKEN_KEY);
    if (!storedToken) return false;

    try {
      const res = await ownerCall<{ must_change_password?: boolean }>("verify");
      const needsChange = res?.must_change_password === true;
      setMustChangePassword(needsChange);
      if (needsChange) localStorage.setItem(OWNER_MUST_CHANGE_KEY, "1");
      else localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
      return true;
    } catch {
      localStorage.removeItem(OWNER_TOKEN_KEY);
      localStorage.removeItem(OWNER_ID_KEY);
      localStorage.removeItem(OWNER_USERNAME_KEY);
      localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
      setToken(null);
      setOwnerId(null);
      setUsername(null);
      setMustChangePassword(false);
      return false;
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (token) {
        const valid = await verifySession();
        if (!valid) {
          setToken(null);
          setOwnerId(null);
          setUsername(null);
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
      const res = await ownerCall<{ session: OwnerLoginResult; security_step?: "setup" | "verify" }>(
        "login", { username, password },
      );
      const result = res?.session;
      if (!result?.token) return { error: "Invalid username or password" };
      setPending({ result, username, step: res.security_step === "setup" ? "setup" : "verify" });
      return {};
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (msg.includes("too_many_attempts")) return { error: "Too many failed attempts. Try again in 15 minutes." };
      if (msg.includes("invalid_credentials")) return { error: "Invalid username or password" };
      return { error: "Login failed" };
    }
  }, []);

  const submitSecurityWord = useCallback(async (
    word: string,
  ): Promise<{ error?: string; mustChangePassword?: boolean }> => {
    if (!pending) return { error: "Please sign in again" };
    if (pending.step === "setup" && word.trim().length < 4) {
      return { error: "Use at least 4 characters" };
    }
    try {
      await ownerCall("security_word", { token: pending.result.token, word });
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (msg.includes("wrong_word")) return { error: "That security word is not correct" };
      if (msg.includes("word_too_short")) return { error: "Use at least 4 characters" };
      setPending(null);
      return { error: "Sign-in expired or too many wrong tries. Please sign in again." };
    }
    const { result, username: name } = pending;
    localStorage.setItem(OWNER_TOKEN_KEY, result.token);
    localStorage.setItem(OWNER_ID_KEY, result.owner_id);
    localStorage.setItem(OWNER_USERNAME_KEY, name);
    setToken(result.token);
    setOwnerId(result.owner_id);
    setUsername(name);
    const needsChange = result.must_change_password === true;
    setMustChangePassword(needsChange);
    if (needsChange) localStorage.setItem(OWNER_MUST_CHANGE_KEY, "1");
    else localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
    setPending(null);
    return { mustChangePassword: needsChange };
  }, [pending]);

  const cancelSecurityStep = useCallback(() => setPending(null), []);

  const changePassword = useCallback(async (newPassword: string): Promise<{ error?: string }> => {
    if (newPassword.length < 12) return { error: "Password must be at least 12 characters" };
    try {
      await ownerCall("change_password", { new_password: newPassword });
      setMustChangePassword(false);
      localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
      return {};
    } catch (err: any) {
      const msg = String(err?.message || "");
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
    localStorage.removeItem(OWNER_TOKEN_KEY);
    localStorage.removeItem(OWNER_ID_KEY);
    localStorage.removeItem(OWNER_USERNAME_KEY);
    localStorage.removeItem(OWNER_MUST_CHANGE_KEY);
    setToken(null);
    setOwnerId(null);
    setUsername(null);
    setMustChangePassword(false);
    toast.success("Signed out");
  }, []);

  return (
    <OwnerAuthContext.Provider
      value={{
        token,
        ownerId,
        username,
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
