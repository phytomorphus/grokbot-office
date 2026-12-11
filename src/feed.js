import { applyRoster, ingest, setConn } from './store.js';
import { DEFAULT_ROSTER } from './roster.js';

const samples = [
  ['HandMan-γ', 'working', '運用ログを整理しています'],
  ['Orca-Beta', 'waiting_user', '見出し案を選んでください'],
  ['Orca-Delta', 'working', '資料を照合しています'],
  ['R-Pawn', 'idle', '次の作業を待機'],
  ['W-Pawn', 'idle', '次の作業を待機'],
  ['B-Pawn', 'working', '検査メモを作成しています'],
  ['Diagram Designer', 'working', 'フロア案を見比べています'],
  ['Animator', 'idle', '確認用の動きを用意しました'],
];
function startDemo(still) {
  setConn('demo', 'live');
  const now = Date.now();
  for (const [bot, status, step] of samples) ingest({ bot, status, step }, now);
  ingest({ routines: { bot: 'HandMan-γ', items: [{ name: '運用ログの整理（デモ）', schedule: '毎朝 9:00', next_run: now + 3600_000 }] } });
  if (still) return;
  const seq = [
    ['Diagram Designer','done','フロア案を比較しました'],
    ['R-Pawn','working','検証を開始しました'],
    ['B-Pawn','error','デモ：入力ファイル待ち'],
    ['R-Pawn','waiting_user','検証結果を確認してください'],
    ['B-Pawn','working','検証を再開しました'],
    ['R-Pawn','done','検証完了'],
  ];
  let i = 0;
  setInterval(() => { const [bot,status,step] = seq[i++ % seq.length]; ingest({ bot,status,step }); }, 5000);
}

export function getTopic(href) {
  const url = new URL(href);
  if (url.searchParams.has('demo') || url.searchParams.has('still')) return '';
  const hash = url.hash.slice(1);
  let raw;
  try { raw = url.searchParams.get('topic') ?? (hash.startsWith('topic=') ? new URLSearchParams(hash).get('topic') : decodeURIComponent(hash)); }
  catch { return ''; }
  return /^[A-Za-z0-9_-]{1,64}$/.test(raw || '') ? raw : '';
}

export function parseBody(text) {
  const body = String(text || '').trim();
  if (body.startsWith('{')) {
    try { return JSON.parse(body); } catch { return null; }
  }
  const [bot, status, ...lines] = body.split('|').map((s) => s.trim());
  return bot && status ? { bot,status,step:lines.join(' | ') } : null;
}
function startNtfy(topic) {
  setConn('ntfy','connecting');
  const es = new EventSource(`https://ntfy.sh/${encodeURIComponent(topic)}/sse?since=24h`);
  es.onopen = () => setConn('ntfy','live');
  es.onerror = () => setConn('ntfy','reconnecting');
  es.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.event && m.event !== 'message') return;
    const body = parseBody(m.message);
    const seconds = Number(m.time);
    if (body) ingest(body, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Date.now());
  };
}
export function startFeed() {
  const topic = getTopic(location.href);
  applyRoster(DEFAULT_ROSTER);
  if (topic) return startNtfy(topic);
  startDemo(new URLSearchParams(location.search).has('still'));
}
