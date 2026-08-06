import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { toast } from "sonner";
import { ownerCall, OWNER_TOKEN_KEY } from "@/lib/ownerApi";

const OWNER_ID_KEY = "fleetops_owner_id";
const OWNER_USERNAME_KEY = "fleetops_owner_username";

interface OwnerLoginResult {
  token: string;
  owner_id: string;
  expires_at: string;
}

interface OwnerAuthContextValue {
  token: string | null;
  ownerId: string | null;
  username: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
  verifySession: () => Promise<boolean>;
}

const OwnerAuthContext = createContext<OwnerAuthContextValue | undefined>(undefined);

export function OwnerAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(OWNER_TOKEN_KEY));
  const [ownerId, setOwnerId] = useState<string | null>(() => localStorage.getItem(OWNER_ID_KEY));
  const [username, setUsername] = useState<string | null>(() => localStorage.getItem(OWNER_USERNAME_KEY));
  const [loading, setLoading] = useState(true);

  const verifySession = useCallback(async (): Promise<boolean> => {
    const storedToken = localStorage.getItem(OWNER_TOKEN_KEY);
    if (!storedToken) return false;

    try {
      await ownerCall("verify");
      return true;
    } catch {
      localStorage.removeItem(OWNER_TOKEN_KEY);
      localStorage.removeItem(OWNER_ID_KEY);
      localStorage.removeItem(OWNER_USERNAME_KEY);
      setToken(null);
      setOwnerId(null);
      setUsername(null);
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

  const login = useCallback(async (username: string, password: string): Promise<{ error?: string }> => {
    try {
      const res = await ownerCall<{ session: OwnerLoginResult }>("login", { username, password });
      const result = res?.session;
      if (!result?.token) return { error: "Invalid username or password" };

      localStorage.setItem(OWNER_TOKEN_KEY, result.token);
      localStorage.setItem(OWNER_ID_KEY, result.owner_id);
      localStorage.setItem(OWNER_USERNAME_KEY, username);
      setToken(result.token);
      setOwnerId(result.owner_id);
      setUsername(username);
      return {};
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (msg.includes("invalid_credentials")) return { error: "Invalid username or password" };
      return { error: "Login failed" };
    }
  }, []);

  const logout = useCallback(async () => {
    const storedToken = localStorage.getItem(OWNER_TOKEN_KEY);
    if (storedToken) {
      try {
        await supabase.rpc("owner_logout", { p_token: storedToken });
      } catch {
        // ignore
      }
    }
    localStorage.removeItem(OWNER_TOKEN_KEY);
    localStorage.removeItem(OWNER_ID_KEY);
    localStorage.removeItem(OWNER_USERNAME_KEY);
    setToken(null);
    setOwnerId(null);
    setUsername(null);
    toast.success("Signed out");
  }, []);

  return (
    <OwnerAuthContext.Provider
      value={{
        token,
        ownerId,
        username,
        isAuthenticated: !!token && !!ownerId,
        loading,
        login,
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
