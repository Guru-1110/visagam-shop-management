import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  // Supabase's own default name, so people who are signed in now stay signed in.
  storageKey = "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token";
function savedSession() {
  try {
    return JSON.parse(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}
// The saved sign-in outlives an expired token and a lost signal. Supabase removes it
// only after a real sign-out, or when the server refuses to renew it.
export const savedUser = () => savedSession()?.user?.id || null;
// With no signal, or once expired, the server cannot be told about a sign-out.
// Forget the sign-in on this device, so the ledger stays closed when the app reopens.
export function forgetUser() {
  if (!navigator.onLine || !(savedSession()?.expires_at * 1000 > Date.now()))
    localStorage.removeItem(storageKey);
}
export function freeClient() {
  const client = createClient(url, key, { auth: { storageKey } });
  const invoke = (method, payload) =>
    client.functions.invoke("shop", { body: { method, payload } });
  return {
    auth: client.auth,
    authApi: {
      onAuthStateChanged(auth, fn) {
        let current;
        return auth.onAuthStateChange((event, session) => {
          // A renewal that fails for lack of signal also arrives without a session.
          const id = session?.user.id || savedUser();
          if (current !== id || event === "TOKEN_REFRESHED") {
            current = id;
            setTimeout(() => fn(id ? { uid: id } : null), 0);
          }
        });
      },
      async signInWithEmailAndPassword(auth, email, password) {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      },
      async signOut(auth) {
        const { error } = await auth.signOut({ scope: "local" });
        if (error && savedSession()) throw error;
      },
    },
    // Renews an expired sign-in. False means the shop cannot be reached yet.
    async ready() {
      const { data } = await client.auth.getSession().catch(() => ({ data: {} }));
      return Boolean(data.session);
    },
    async call(method, payload) {
      let { data, error } = await invoke(method, payload);
      // This phone's clock may hide that the sign-in has expired: renew it and try once more.
      if (
        error?.context?.status === 401 &&
        (await client.auth.refreshSession()).data.session
      )
        ({ data, error } = await invoke(method, payload));
      if (error) {
        const status = error.context?.status;
        const reason = await error.context?.json?.().catch(() => null);
        throw Object.assign(Error(reason?.error || error.message), {
          code:
            status === 403
              ? "functions/permission-denied"
              : status === 422
                ? "functions/failed-precondition"
                : "unavailable",
        });
      }
      return data;
    },
  };
}
