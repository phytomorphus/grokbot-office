export const OPS = '運用フロア', STUDIO = '制作フロア', SLEEP = '休止中フロア';
export const DEFAULT_ROSTER = [
  ['HandMan-γ', OPS, 'hex', '#FD690F'],
  ['Orca-Beta', OPS, 'round', '#959595'],
  ['Orca-Delta', OPS, 'round', '#FFFFFF'],
  ['R-Pawn', OPS, 'capsule', '#FF263B'],
  ['W-Pawn', OPS, 'capsule', '#FFFFFF'],
  ['B-Pawn', OPS, 'capsule', '#959595'],
  ['Diagram Designer', STUDIO, 'tablet', '#959595'],
  ['Animator', STUDIO, 'squircle', '#FF263B'],
  ['Alpha-お休み中', SLEEP, 'round', '#936439'],
].map(([name,team,shape,color]) => ({ name,team,shape,color }));
const old = new Map([
  ['delta','Orca-Delta'], ['beta','Orca-Beta'], ['gamma','HandMan-γ'],
  ['handman-α','Alpha-お休み中'], ['handman-alpha','Alpha-お休み中'],
]);
const preferred = new Map(DEFAULT_ROSTER.map(({name}) => [name.toLowerCase(), name]));
export const canonical = (raw) => {
  const name = String(raw ?? '').normalize('NFKC').trim();
  const lower = name.toLowerCase();
  return old.get(lower) ?? preferred.get(lower) ?? name;
};
export const botKey = (raw) => canonical(raw).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
export const isSleeping = (name) => canonical(name) === 'Alpha-お休み中';
