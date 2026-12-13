import source from "lib-jitsi-meet/dist/umd/lib-jitsi-meet.min.js?url";
import type Jitsi from "JitsiMeetJS";

declare global {
  interface Window {
    JitsiMeetJS: typeof Jitsi;
  }
}
let loading: Promise<typeof Jitsi> | undefined;

// The SDK installs global WebRTC handlers. Load it once, only when joining a call.
export function loadJitsi() {
  return (loading ??= new Promise<typeof Jitsi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = source;
    script.onerror = () => reject(new Error("Could not load Jitsi"));
    script.onload = () => {
      try {
        const sdk = window.JitsiMeetJS;
        sdk.init({ disableAudioLevels: false });
        resolve(sdk);
      } catch (error) {
        reject(error);
      }
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  }));
}
