// Tiny key-value data layer.
// - On Vercel: Upstash Redis (env vars added by the Vercel Marketplace integration).
// - Locally with no env vars: a JSON file at .data/db.json.
import "server-only";
import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import path from "path";
import { randomBytes } from "crypto";
import type { Answers } from "./questions";

export type Participant = {
  id: string;
  name: string;
  pinHash: string;
  answers: Answers;
  createdAt: number;
};

export type Settings = {
  registrationOpen: boolean;
  gameUnlocked: boolean;
  budget: string;
};

export const DEFAULT_SETTINGS: Settings = { registrationOpen: true, gameUnlocked: false, budget: "$15" };

export interface Store {
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  listParticipants(): Promise<Participant[]>;
  getParticipant(id: string): Promise<Participant | null>;
  saveParticipant(p: Participant): Promise<void>;
  deleteParticipant(id: string): Promise<void>;
  /** giverId -> receiverId, filled in as people play */
  getPairings(): Promise<Record<string, string>>;
  /** giverId -> timestamp of draw */
  getDrawn(): Promise<Record<string, number>>;
  /** Record giver -> receiver. Returns false if the receiver was already taken. */
  claim(giverId: string, receiverId: string): Promise<boolean>;
  resetDraws(): Promise<void>;
  /** The hidden name behind each house for one player's current game. */
  setRound(id: string, houses: string[]): Promise<void>;
  getRound(id: string): Promise<string[] | null>;
  /** Global lock so two simultaneous draws can't collide. */
  lock(): Promise<() => Promise<void>>;
  failedPin(id: string): Promise<number>;
  getFailedPins(id: string): Promise<number>;
  clearFailedPins(id: string): Promise<void>;
  wipeAll(): Promise<void>;
}

const K = {
  settings: "ss:settings",
  people: "ss:participants",
  pairings: "ss:pairings",
  taken: "ss:taken",
  drawn: "ss:drawn",
  lock: "ss:drawlock",
  round: (id: string) => `ss:round:${id}`,
  fails: (id: string) => `ss:pinfail:${id}`,
};
const FAIL_WINDOW_SEC = 10 * 60;
const ROUND_TTL_SEC = 6 * 60 * 60;

function parse<T>(v: unknown): T {
  return (typeof v === "string" ? JSON.parse(v) : v) as T;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class RedisStore implements Store {
  constructor(private r: Redis) {}
  async getSettings() {
    const v = await this.r.get(K.settings);
    return { ...DEFAULT_SETTINGS, ...(v ? parse<Partial<Settings>>(v) : {}) };
  }
  async saveSettings(s: Settings) {
    await this.r.set(K.settings, JSON.stringify(s));
  }
  async listParticipants() {
    const all = (await this.r.hgetall<Record<string, unknown>>(K.people)) ?? {};
    return Object.values(all).map((v) => parse<Participant>(v)).sort((a, b) => a.createdAt - b.createdAt);
  }
  async getParticipant(id: string) {
    const v = await this.r.hget(K.people, id);
    return v ? parse<Participant>(v) : null;
  }
  async saveParticipant(p: Participant) {
    await this.r.hset(K.people, { [p.id]: JSON.stringify(p) });
  }
  async deleteParticipant(id: string) {
    await this.r.hdel(K.people, id);
  }
  async getPairings() {
    const all = (await this.r.hgetall<Record<string, unknown>>(K.pairings)) ?? {};
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, String(v)]));
  }
  async getDrawn() {
    const all = (await this.r.hgetall<Record<string, unknown>>(K.drawn)) ?? {};
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Number(v)]));
  }
  async claim(giverId: string, receiverId: string) {
    if ((await this.r.hsetnx(K.taken, receiverId, giverId)) !== 1) return false;
    await this.r.hset(K.pairings, { [giverId]: receiverId });
    await this.r.hset(K.drawn, { [giverId]: Date.now() });
    return true;
  }
  async resetDraws() {
    const rounds = await this.r.keys("ss:round:*");
    await this.r.del(K.pairings, K.taken, K.drawn, ...rounds);
  }
  async setRound(id: string, houses: string[]) {
    await this.r.set(K.round(id), JSON.stringify(houses), { ex: ROUND_TTL_SEC });
  }
  async getRound(id: string) {
    const v = await this.r.get(K.round(id));
    return v ? parse<string[]>(v) : null;
  }
  async lock() {
    const token = randomBytes(8).toString("hex");
    for (let i = 0; i < 50; i++) {
      if (await this.r.set(K.lock, token, { nx: true, px: 8000 })) {
        return async () => {
          if ((await this.r.get(K.lock)) === token) await this.r.del(K.lock);
        };
      }
      await sleep(100);
    }
    throw new Error("The North Pole is busy. Try again in a few seconds.");
  }
  async failedPin(id: string) {
    const n = await this.r.incr(K.fails(id));
    if (n === 1) await this.r.expire(K.fails(id), FAIL_WINDOW_SEC);
    return n;
  }
  async getFailedPins(id: string) {
    return Number((await this.r.get(K.fails(id))) ?? 0);
  }
  async clearFailedPins(id: string) {
    await this.r.del(K.fails(id));
  }
  async wipeAll() {
    const keys = await this.r.keys("ss:*");
    if (keys.length) await this.r.del(...keys);
  }
}

type FileDb = {
  settings: Settings;
  people: Record<string, Participant>;
  pairings: Record<string, string>;
  drawn: Record<string, number>;
  rounds: Record<string, string[]>;
  fails: Record<string, { n: number; until: number }>;
};
const emptyDb = (): FileDb => ({ settings: { ...DEFAULT_SETTINGS }, people: {}, pairings: {}, drawn: {}, rounds: {}, fails: {} });

class FileStore implements Store {
  private file = path.join(process.cwd(), ".data", "db.json");
  private chain: Promise<unknown> = Promise.resolve();
  private async load(): Promise<FileDb> {
    try {
      const db = { ...emptyDb(), ...(JSON.parse(await fs.readFile(this.file, "utf8")) as Partial<FileDb>) };
      db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
      return db;
    } catch {
      return emptyDb();
    }
  }
  private async save(db: FileDb) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(db, null, 2));
  }
  private mutate<T>(fn: (db: FileDb) => T): Promise<T> {
    const run = this.chain.then(async () => {
      const db = await this.load();
      const out = fn(db);
      await this.save(db);
      return out;
    });
    this.chain = run.catch(() => {});
    return run;
  }
  async getSettings() {
    return (await this.load()).settings;
  }
  async saveSettings(s: Settings) {
    await this.mutate((db) => void (db.settings = s));
  }
  async listParticipants() {
    return Object.values((await this.load()).people).sort((a, b) => a.createdAt - b.createdAt);
  }
  async getParticipant(id: string) {
    return (await this.load()).people[id] ?? null;
  }
  async saveParticipant(p: Participant) {
    await this.mutate((db) => void (db.people[p.id] = p));
  }
  async deleteParticipant(id: string) {
    await this.mutate((db) => void delete db.people[id]);
  }
  async getPairings() {
    return (await this.load()).pairings;
  }
  async getDrawn() {
    return (await this.load()).drawn;
  }
  async claim(giverId: string, receiverId: string) {
    return this.mutate((db) => {
      if (Object.values(db.pairings).includes(receiverId) || db.pairings[giverId]) return false;
      db.pairings[giverId] = receiverId;
      db.drawn[giverId] = Date.now();
      return true;
    });
  }
  async resetDraws() {
    await this.mutate((db) => {
      db.pairings = {};
      db.drawn = {};
      db.rounds = {};
    });
  }
  async setRound(id: string, houses: string[]) {
    await this.mutate((db) => void (db.rounds[id] = houses));
  }
  async getRound(id: string) {
    return (await this.load()).rounds[id] ?? null;
  }
  private locked: Promise<void> = Promise.resolve();
  async lock() {
    let release!: () => void;
    const prev = this.locked;
    this.locked = new Promise<void>((r) => (release = r));
    await prev;
    return async () => release();
  }
  async failedPin(id: string) {
    return this.mutate((db) => {
      const now = Date.now();
      const cur = db.fails[id];
      const active = cur && cur.until > now;
      const n = active ? cur.n + 1 : 1;
      db.fails[id] = { n, until: active ? cur.until : now + FAIL_WINDOW_SEC * 1000 };
      return n;
    });
  }
  async getFailedPins(id: string) {
    const f = (await this.load()).fails[id];
    return f && f.until > Date.now() ? f.n : 0;
  }
  async clearFailedPins(id: string) {
    await this.mutate((db) => void delete db.fails[id]);
  }
  async wipeAll() {
    await this.mutate((db) => void Object.assign(db, emptyDb()));
  }
}

let store: Store | null = null;
export function getStore(): Store {
  if (store) return store;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    store = new RedisStore(new Redis({ url, token }));
  } else {
    if (process.env.VERCEL) {
      throw new Error("No Upstash Redis configured. Add Upstash from the Vercel Marketplace and redeploy.");
    }
    store = new FileStore();
  }
  return store;
}
