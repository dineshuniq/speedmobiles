import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, setToken, setUnauthorizedHandler, tokenStore, type Me } from "./api";

type Session = {
  status: "loading" | "signed-out" | "signed-in";
  me: Me | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Session["status"]>("loading");
  const [me, setMe] = useState<Me | null>(null);

  const reset = useCallback(async () => {
    setToken(null);
    await tokenStore.clear().catch(() => undefined);
    qc.clear();
    setMe(null);
    setStatus("signed-out");
  }, [qc]);

  // Restore a saved session on launch; any 401 later drops back to sign-in.
  useEffect(() => {
    setUnauthorizedHandler(() => void reset());
    (async () => {
      const saved = await tokenStore.get().catch(() => null);
      if (!saved) return setStatus("signed-out");
      setToken(saved);
      try {
        setMe(await api<Me>("me"));
        setStatus("signed-in");
      } catch {
        await reset();
      }
    })();
  }, [reset]);

  const signIn = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; me: Me }>("session", { body: { email, password } });
    setToken(r.token);
    await tokenStore.set(r.token);
    setMe(r.me);
    setStatus("signed-in");
  }, []);

  const signOut = useCallback(async () => {
    await api("session", { method: "DELETE" }).catch(() => undefined);
    await reset();
  }, [reset]);

  const value = useMemo(() => ({ status, me, signIn, signOut }), [status, me, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
