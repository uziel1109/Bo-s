import { ANIMS, mix, solve, L } from './rig.mjs';
const N = Number(process.argv[2] ?? 14);
const out = {};
for (const [k, a] of Object.entries(ANIMS)) {
  const frames = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const p = mix(a.a, a.b, a.hold ? t * 0.3 : t);
    frames.push(solve(a.anchor, p));
  }
  out[k] = { anchor: a.anchor, equip: a.equip, props: a.props ?? [], front: a.front ?? null, frames, rest: solve(a.anchor, a.a), end: solve(a.anchor, a.b) };
}
console.log(JSON.stringify({ L, anims: out }));
