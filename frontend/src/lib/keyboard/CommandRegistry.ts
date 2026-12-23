export type CommandCategory = "Symbols" | "Chart" | "Drawings" | "Navigation";

export interface CommandItem {
  id: string;
  label: string;
  description?: string;
  category: CommandCategory;
  shortcut?: string;
  aliases?: string[];
  /** Keywords used for fuzzy matching */
  keywords?: string[];
  execute: () => void;
}

/**
 * Simple subsequence + prefix fuzzy matcher.
 * Returns score > 0 when matched (higher = better), or 0 when unmatched.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const t = text.trim().toLowerCase();
  if (!q) return 1;
  if (!t) return 0;

  if (t === q) return 120;
  if (t.startsWith(q)) return 95 - Math.min(20, (t.length - q.length) * 0.5);

  const wordIdx = t.indexOf(` ${q}`);
  if (wordIdx !== -1) return 80;

  const subIdx = t.indexOf(q);
  if (subIdx !== -1) return 70 - Math.min(20, subIdx);

  // Subsequence fuzzy score
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      score += 4 + Math.min(6, consecutive * 2);
    } else {
      consecutive = 0;
    }
  }
  return qi === q.length ? score : 0;
}

export class CommandRegistry {
  private readonly commands = new Map<string, CommandItem>();
  private readonly listeners = new Set<() => void>();

  register(command: CommandItem): () => void {
    this.commands.set(command.id, command);
    this.notify();
    return () => {
      if (this.commands.get(command.id) === command) {
        this.commands.delete(command.id);
        this.notify();
      }
    };
  }

  registerMany(items: CommandItem[]): () => void {
    for (const cmd of items) {
      this.commands.set(cmd.id, cmd);
    }
    this.notify();
    return () => {
      for (const cmd of items) {
        if (this.commands.get(cmd.id) === cmd) {
          this.commands.delete(cmd.id);
        }
      }
      this.notify();
    };
  }

  get(id: string): CommandItem | undefined {
    return this.commands.get(id);
  }

  getAll(): CommandItem[] {
    return Array.from(this.commands.values());
  }

  search(query: string): CommandItem[] {
    const all = this.getAll();
    const q = query.trim();
    if (!q) return all;

    const scored: { item: CommandItem; score: number }[] = [];
    for (const item of all) {
      let best = Math.max(
        fuzzyScore(q, item.label),
        fuzzyScore(q, item.category) * 0.6,
        item.description ? fuzzyScore(q, item.description) * 0.75 : 0
      );
      if (item.aliases) {
        for (const a of item.aliases) {
          best = Math.max(best, fuzzyScore(q, a) * 0.95);
        }
      }
      if (item.keywords) {
        for (const kw of item.keywords) {
          best = Math.max(best, fuzzyScore(q, kw) * 0.85);
        }
      }
      if (best > 0) {
        scored.push({ item, score: best });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
    return scored.map((s) => s.item);
  }

  execute(id: string): boolean {
    const cmd = this.commands.get(id);
    if (!cmd) return false;
    cmd.execute();
    return true;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }
}

export const commandRegistry = new CommandRegistry();
