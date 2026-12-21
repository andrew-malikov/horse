function mediaErrorName(error: unknown) {
  if (error instanceof Error && error.name === "gum.general" && "gum" in error) {
    const gum = error.gum;
    if (gum && typeof gum === "object" && "error" in gum) error = gum.error;
  }
  return error instanceof Error ? error.name : "";
}

// Preview uses getUserMedia directly. Jitsi wraps its errors during a call.
export function inputError(
  kind: "audio" | "video",
  deviceId: string | undefined,
  error: unknown,
  phase: "preview" | "call",
) {
  const input = kind === "audio" ? "microphone" : "camera";
  const choose = phase === "call" ? "in Meeting devices" : "above";
  switch (mediaErrorName(error)) {
    case "NotAllowedError":
    case "gum.permission_denied":
      return `Allow Horse to use your ${input} in privacy settings, then try again.`;
    case "NotFoundError":
    case "gum.not_found":
      if (!deviceId) return `No ${input} found. Connect one and try again.`;
      break;
    case "OverconstrainedError":
    case "gum.constraint_failed":
      if (!deviceId) return `Try a different ${input} ${choose}.`;
      break;
    case "NotReadableError":
      return `Can’t start your ${input}. Close other apps using it and try again.`;
    case "gum.timeout":
      return `Your ${input} took too long to start. Try again.`;
    default:
      return `Can’t start your ${input}. Try again or choose another ${choose}.`;
  }
  return `Selected ${input} unavailable. Reconnect it or choose another ${choose}.`;
}
