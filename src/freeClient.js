import { createClient } from "@supabase/supabase-js";
export function freeClient() {
  const url = import.meta.env.VITE_SUPABASE_URL,
    key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const client = createClient(url, key);
  return {
    auth: client.auth,
    authApi: {
      onAuthStateChanged(auth, fn) {
        let current;
        return auth.onAuthStateChange((_event, session) => {
          const id = session?.user.id || null;
          if (current !== id) {
            current = id;
            setTimeout(() => fn(session ? { uid: id } : null), 0);
          }
        });
      },
      async signInWithEmailAndPassword(auth, email, password) {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      },
      async signOut(auth) {
        const { error } = await auth.signOut({ scope: "local" });
        if (error) throw error;
      },
    },
    async call(method, payload) {
      const { data, error } = await client.functions.invoke("shop", {
        body: { method, payload },
      });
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
