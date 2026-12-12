import { useState } from "react";

import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";

export function useSignIn(signIn: Backend["signIn"]) {
  const { send } = AppActor.useActorRef();
  const server = AppActor.useSelector(
    (s) => s.context.settings.server || "https://chatzone.o3t.ru",
  );
  const connecting = AppActor.useSelector((s) => s.matches("connecting"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function start(address = server) {
    setError("");
    setPending(true);
    try {
      const connection = await signIn(address);
      if (connection) send({ type: "connect", connection });
    } catch (cause) {
      setError(String(cause));
    } finally {
      setPending(false);
    }
  }

  return {
    server,
    start,
    error,
    clearError: () => setError(""),
    progress: pending ? "Waiting for sign-in…" : connecting ? "Connecting…" : null,
  };
}

export type SignIn = ReturnType<typeof useSignIn>;
