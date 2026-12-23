export interface KeyBinding {
  id: string;
  /** Canonical combo e.g. "Mod+K", "Alt+T", "Alt+Shift+R", "/", "Escape", "Shift+/", "Delete" */
  combo: string;
  priority?: number;
  allowInInput?: boolean;
  allowWhenModalOpen?: boolean;
  handler: (e: KeyboardEvent) => boolean | void;
}

export interface ParsedCombo {
  mod: boolean; // Ctrl on Win/Linux, Cmd on macOS
  alt: boolean;
  shift: boolean;
  key: string; // normalized lowercase key name
}

export function parseCombo(combo: string): ParsedCombo {
  const parts = combo.split("+").map((p) => p.trim());
  let mod = false;
  let alt = false;
  let shift = false;
  let rawKey = "";

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "mod" || lower === "ctrl" || lower === "cmd" || lower === "meta") {
      mod = true;
    } else if (lower === "alt" || lower === "opt" || lower === "option") {
      alt = true;
    } else if (lower === "shift") {
      shift = true;
    } else {
      rawKey = part;
    }
  }

  const key = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey.toLowerCase();
  return { mod, alt, shift, key };
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    const tag = (target as { tagName?: string } | null)?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  if (target.closest("[contenteditable='true']")) return true;
  return false;
}

export function matchesCombo(e: KeyboardEvent, parsed: ParsedCombo): boolean {
  const eventMod = e.ctrlKey || e.metaKey;
  if (parsed.mod !== eventMod) return false;
  if (parsed.alt !== e.altKey) return false;

  // For "?" (Shift+/), accept either Shift+/ or literal "?" regardless of layout
  if (parsed.shift && parsed.key === "/" && (e.key === "?" || (e.shiftKey && e.key === "/"))) {
    return true;
  }

  if (parsed.shift !== e.shiftKey) return false;
  return e.key.toLowerCase() === parsed.key;
}

export class KeyboardShortcutManager {
  private bindings: { binding: KeyBinding; parsed: ParsedCombo }[] = [];
  private fallbackListener?: (e: KeyboardEvent) => void;
  private isModalOpenFn: () => boolean = () => false;
  private attached = false;

  setModalStateGetter(fn: () => boolean): void {
    this.isModalOpenFn = fn;
  }

  setFallbackListener(fn?: (e: KeyboardEvent) => void): void {
    this.fallbackListener = fn;
  }

  register(binding: KeyBinding): () => void {
    const entry = { binding, parsed: parseCombo(binding.combo) };
    this.bindings.push(entry);
    this.bindings.sort((a, b) => (b.binding.priority ?? 0) - (a.binding.priority ?? 0));
    return () => {
      this.bindings = this.bindings.filter((item) => item !== entry);
    };
  }

  attach(): void {
    if (this.attached || typeof window === "undefined") return;
    window.addEventListener("keydown", this.handleKeyDown, true);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached || typeof window === "undefined") return;
    window.removeEventListener("keydown", this.handleKeyDown, true);
    this.attached = false;
  }

  /** Public dispatcher for both DOM events and unit tests */
  dispatch(e: KeyboardEvent): boolean {
    const inInput = isEditableTarget(e.target);
    const modalOpen = this.isModalOpenFn();

    for (const { binding, parsed } of this.bindings) {
      if (inInput && !binding.allowInInput) continue;
      if (modalOpen && !binding.allowWhenModalOpen) continue;
      if (!matchesCombo(e, parsed)) continue;

      const handled = binding.handler(e);
      if (handled !== false) {
        return true;
      }
    }

    if (!inInput && !modalOpen && this.fallbackListener) {
      this.fallbackListener(e);
    }
    return false;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.dispatch(e);
  };
}

export const keyboardShortcutManager = new KeyboardShortcutManager();
