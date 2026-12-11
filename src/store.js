// Bot roster + live status. Everything the office shows comes from here.

import { PET_SHAPES } from './pets.js';
import { OPS, DEFAULT_ROSTER, canonical, botKey, isSleeping } from './roster.js';

const listeners = new Set();

export const state = {
  teams: [], // top floor first
  bots: new Map(),
  activity: [],
  finished: [],
  routines: [],
  source: 'demo',
  usageUnit: 'tokens', // what bot.usage counts
  plan: null, // account-wide usage, when the source knows it
  conn: 'live',
};

// Grok Bot's own avatar colours
const PALETTE = ['#FF263C', '#FF6700', '#FF9800', '#00C972', '#00BCA6', '#1084FE', '#9159FE', '#FF309B', '#936439', '#777777'];
export const SHAPES = [...PET_SHAPES, 'drop', 'cube', 'tri', 'ghost'];
const STATES = new Set(['working', 'waiting', 'error', 'resting']);
const ALIASES = {
  start: 'working', started: 'working', busy: 'working', running: 'working', step: 'working',
  done: 'resting', finished: 'resting', complete: 'resting', completed: 'resting', idle: 'resting', rest: 'resting',
  stuck: 'error', failed: 'error', fail: 'error',
  waiting_user: 'waiting', need: 'waiting', needs: 'waiting', blocked: 'waiting', ask: 'waiting', question: 'waiting',
};

export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const notify = (kind, bot) => listeners.forEach((fn) => fn(kind, bot));

export const slug = botKey;
export const isDone = (bot, now = Date.now()) => bot.doneAt != null && now >= bot.doneAt && now - bot.doneAt < 2200;

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function makeBot(b, at) {
  const name = canonical(b.name || b.id);
  const id = DEFAULT_ROSTER.some((entry) => entry.name === name) ? slug(name) : slug(b.id || name);
  const h = hash(id);
  return {
    id,
    name: name.slice(0, 40),
    team: String(b.team || OPS).slice(0, 30),
    shape: SHAPES.includes(b.shape) ? b.shape : PET_SHAPES[h % PET_SHAPES.length],
    color: /^#[0-9a-f]{3,8}$/i.test(b.color || '') ? b.color : PALETTE[(h >>> 3) % PALETTE.length],
    chat: /^(https?:\/\/|grokbot:\/\/agent\/)/.test(b.chat || '') ? b.chat : '',
    state: 'resting', task: '', since: at, wsince: at,
    steps: 0, tasks: 0, workedMs: 0, usage: 0, recent: [],
  };
}

export function applyRoster(list, at = Date.now()) {
  const seen = new Set();
  const teams = [];
  for (const raw of list || []) {
    if (!raw || (typeof raw.name !== 'string' && typeof raw.id !== 'string')) continue;
    const name = canonical(raw.name || raw.id);
    const defaults = DEFAULT_ROSTER.find((entry) => entry.name === name);
    const fresh = makeBot({ ...defaults, ...raw, name, ...(isSleeping(name) ? defaults : {}) }, at);
    if (!fresh.id) continue;
    const prev = state.bots.get(fresh.id);
    const bot = prev
      ? Object.assign(prev, { name: fresh.name, team: fresh.team, shape: fresh.shape, color: fresh.color, chat: fresh.chat || prev.chat })
      : fresh;
    if (raw.usage != null) bot.usage = +raw.usage || 0;
    state.bots.set(bot.id, bot);
    seen.add(bot.id);
    if (!teams.includes(bot.team)) teams.push(bot.team);
  }
  for (const id of [...state.bots.keys()]) if (!seen.has(id)) state.bots.delete(id);
  state.teams = teams;
  notify('roster');
}

function normState(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (STATES.has(s)) return s;
  return Object.hasOwn(ALIASES, s) ? ALIASES[s] : null;
}

function describe(s, task, done) {
  if (done) return task ? `完了：${task}` : '作業完了';
  if (s === 'working') return task || '作業中';
  if (s === 'waiting') return `呼んでいます${task ? `：${task}` : ''}`;
  if (s === 'error') return `エラー${task ? `：${task}` : ''}`;
  return task ? `前回：${task}` : '待機中';
}

function findBot(key) {
  return state.bots.get(slug(key)) || [...state.bots.values()].find((b) => b.name.toLowerCase() === String(key).toLowerCase());
}

export function applyStatus(msg, at = Date.now()) {
  const key = msg.bot ?? msg.id ?? msg.name;
  if (typeof key !== 'string' || !slug(key) || isSleeping(key)) return;
  const raw = String(msg.state ?? msg.status ?? '').toLowerCase().trim();
  if (!normState(raw)) return;
  let bot = findBot(key);
  if (!bot) {
    // An unknown bot walks in on its own; new teams go on top.
    bot = makeBot({ name: key, team: msg.team, shape: msg.shape, color: msg.color, chat: msg.chat }, at);
    state.bots.set(bot.id, bot);
    if (!state.teams.includes(bot.team)) state.teams.unshift(bot.team);
    notify('roster');
  }
  const next = normState(raw);
  const done = ['done','finished','complete','completed'].includes(raw);
  if (bot.lastAt != null && at < bot.lastAt) return;
  bot.lastAt = at;
  if (!done) delete bot.doneAt;
  if (bot.state === 'working') bot.workedMs += Math.max(0, at - bot.wsince);
  bot.wsince = at;
  if (next !== bot.state) bot.since = at;
  bot.state = next;
  const step = msg.step ?? msg.task;
  if (typeof step === 'string') bot.task = step.slice(0, 140);
  if (next === 'working') bot.steps++;
  if (done) {
    bot.tasks++;
    bot.doneAt = at;
    state.finished.unshift({ id: bot.id, task: bot.task, at });
    state.finished.splice(12);
  }
  if (msg.usage != null) bot.usage = +msg.usage || bot.usage;
  const line = { at, id: bot.id, state: next, text: describe(next, bot.task, done) };
  // keep newest first even when old lines arrive late (replays, demo start)
  const put = (list, n) => { const i = list.findIndex((x) => x.at <= at); list.splice(i < 0 ? list.length : i, 0, line); list.splice(n); };
  put(bot.recent, 6);
  put(state.activity, 40);
  notify('status', bot);
}

export function applyUsage(msg) {
  if (msg.unit) state.usageUnit = String(msg.unit).slice(0, 20);
  const list = Array.isArray(msg.bots) ? msg.bots : [msg];
  for (const u of list) {
    const bot = findBot(u.bot ?? u.id ?? u.name ?? '');
    if (bot) bot.usage = +(u.used ?? u.usage) || bot.usage;
  }
  notify('usage');
}

// One message from the feed: {t:'roster'|'usage'|'routines', ...} or a status line.
export function ingest(msg, at = Date.now()) {
  if (!msg || typeof msg !== 'object') return;
  if (Array.isArray(msg)) return;
  const t = msg.t || msg.type;
  const roster = Array.isArray(msg.roster) ? msg.roster : msg.roster?.bots ?? (t === 'roster' ? msg.bots : null);
  if (Array.isArray(roster) && roster.length) applyRoster(roster, at);
  else if (t === 'usage') applyUsage(msg);
  else if (t === 'plan') { state.plan = { percent: +msg.percent || 0, resetAt: +msg.resetAt || 0, label: String(msg.label || '').slice(0, 30) }; notify('plan'); }
  else if (msg.routines || t === 'routines') {
    const groups = msg.routines ? [msg.routines] : Array.isArray(msg.list) ? msg.list : [];
    for (const g of groups.slice(0, 20)) {
      if (typeof g?.bot !== 'string' || !slug(g.bot) || !Array.isArray(g.items)) continue;
      const bot = canonical(g.bot);
      const items = g.items.filter((i) => typeof i?.name === 'string').slice(0, 20).map((i) => ({
        name: i.name.slice(0, 100), schedule: String(i.schedule ?? '').slice(0, 100),
        next_run: typeof i.next_run === 'number' ? i.next_run : String(i.next_run ?? '').slice(0, 100),
      }));
      state.routines = [...state.routines.filter((r) => slug(r.bot) !== slug(bot)), { bot, items }].slice(-20);
    }
    notify('routines');
  } else if (!roster) applyStatus(msg, at);
}

export const workedMs = (b, now = Date.now()) => b.workedMs + (b.state === 'working' ? now - b.wsince : 0);
export const setConn = (source, conn) => { state.source = source; state.conn = conn; notify('conn'); };
