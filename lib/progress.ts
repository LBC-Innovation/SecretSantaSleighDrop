// Remembers, on this device only, how far someone has got, so the title screen
// can show the right next step. Nothing secret is stored here: just a flag and a first name.
const KEY = "sleighdrop:progress";

export type Progress = { registered?: string; at?: number };

export function getProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Progress;
  } catch {
    return {};
  }
}

export function markRegistered(name: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...getProgress(), registered: name, at: Date.now() }));
  } catch {
    // private mode or storage blocked: the "Already registered?" link still works
  }
}
