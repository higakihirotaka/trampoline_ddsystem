/**
 * E（実施）の計算。CJP画面・会場ディスプレイ・スコアビューアで同じ計算を使うための共通部品。
 * （以前は3つの画面にそれぞれ同じような計算が書かれていて、シンクロの丸め方などが少しずつ違っていた）
 *
 * 減点は「1審判・1技あたりの減点（0.1刻み。例 0.3）」の配列で受け取る。未入力は null。
 *   個人:     技ごとに、中間2名の減点の合計。E = 有効技数 × 2.0 − 合計減点
 *   シンクロ: 技ごとに、E審判2人・4人なら全員の平均、6人なら E1・E3・E5 の中央値と E2・E4・E6 の中央値の平均。
 *             E = 有効技数 × 1.0 − 合計減点（小数第2位に四捨五入）
 *   着地は、有効技数が10のときだけ数える。
 */

/** 中間2名（並べて真ん中の2つ）の合計と、選ばれた審判の位置。2人未満なら合計0 */
export function middle2(values) {
  const filled = values.map((v, i) => ({ v, i })).filter(x => x.v !== null && x.v !== undefined);
  if (filled.length < 2) return { sum: 0, indices: new Set(), midMin: null, midMax: null };
  const sorted = [...filled].sort((a, b) => a.v - b.v);
  const mid = Math.floor((sorted.length - 2) / 2);
  const v0 = sorted[mid].v, v1 = sorted[mid + 1].v;
  return { sum: v0 + v1, indices: new Set([sorted[mid].i, sorted[mid + 1].i]), midMin: Math.min(v0, v1), midMax: Math.max(v0, v1) };
}

/** middle2 を、審判の一部（groupIdxs。例 [0,2,4] = E1,E3,E5）だけで行う。indices は全体の中での位置 */
export function middle2Group(allVals, groupIdxs) {
  const r = middle2(groupIdxs.map(gi => allVals[gi]));
  return { ...r, indices: new Set([...r.indices].map(li => groupIdxs[li])) };
}

/** 中央値（1人ならその値、2人なら平均、3人以上なら並べて真ん中）。入力が無ければ null */
export function median1(values) {
  const filled = values.filter(v => v !== null && v !== undefined).sort((a, b) => a - b);
  if (filled.length === 0) return null;
  if (filled.length === 1) return filled[0];
  if (filled.length === 2) return (filled[0] + filled[1]) / 2;
  return filled[Math.floor(filled.length / 2)];
}

/** シンクロの1技の減点（審判数 numE に応じた平均）。hasData: 1人でも入力があるか */
export function synchroEDed(values, numE) {
  const filled = values.filter(v => v !== null && v !== undefined);
  if (filled.length === 0) return { avg: 0, hasData: false };
  if (numE <= 4) return { avg: filled.reduce((a, b) => a + b, 0) / filled.length, hasData: true };
  const medOdd = median1([values[0], values[2], values[4]]);    // E1, E3, E5
  const medEven = median1([values[1], values[3], values[5]]);   // E2, E4, E6
  if (medOdd === null && medEven === null) return { avg: 0, hasData: false };
  if (medOdd === null) return { avg: medEven, hasData: true };
  if (medEven === null) return { avg: medOdd, hasData: true };
  return { avg: (medOdd + medEven) / 2, hasData: true };
}

/** 小数第2位に四捨五入（0.025刻みの値が浮動小数で …4999 になって切り下がらないよう、微小値を足す） */
export const round2HalfUp = v => Math.round(v * 100 + 1e-6) / 100;

/** 1技（または着地）の減点。画面の色分けに使う情報（indices / midMin / midMax / groupData）も返す */
export function skillEDed(vals, { synchro, numE }) {
  if (!synchro) return middle2(vals);
  const r = synchroEDed(vals, numE);
  let indices = new Set(), groupData = null;
  if (numE >= 6) {
    const odd = middle2Group(vals, [0, 2, 4]), even = middle2Group(vals, [1, 3, 5]);
    indices = new Set([...odd.indices, ...even.indices]);
    groupData = { oddResult: odd, evenResult: even };
  }
  return { sum: r.avg, indices, midMin: null, midMax: null, hasData: r.hasData, groupData };
}

/**
 * Eの計算。
 * @param judges  { E1: { deductions: [10], landing }, E2: … }（パネルの接頭辞は外したもの）
 * @param jKeys   数える審判（例 ['E1','E2','E3','E4']）
 * @param vLimit  有効技数（0〜10）
 * @param synchro シンクロか
 * @param numE    E審判の人数（シンクロの平均のしかたに使う）
 * @returns { skillResults[10], landingResult, totalDed, execution }
 */
export function calcExecution({ judges, jKeys, vLimit = 10, synchro = false, numE = jKeys.length }) {
  const opt = { synchro, numE };
  const skillResults = Array.from({ length: 10 }, (_, si) => skillEDed(jKeys.map(k => (judges[k]?.deductions || [])[si] ?? null), opt));
  const landingResult = vLimit === 10
    ? skillEDed(jKeys.map(k => judges[k]?.landing ?? null), opt)
    : (synchro ? { sum: 0, indices: new Set(), midMin: null, midMax: null, hasData: false, groupData: null } : { sum: 0, indices: new Set(), midMin: null, midMax: null });
  const totalDed = skillResults.slice(0, vLimit).reduce((a, r) => a + r.sum, 0) + landingResult.sum;
  const execution = synchro ? round2HalfUp(vLimit * 1.0 - totalDed) : vLimit * 2.0 - totalDed;
  return { skillResults, landingResult, totalDed, execution };
}

/**
 * 順位表に出す、技ごとのE減点（点単位。例 0.3）と着地。
 * CJP が確定時に保存した値（officialEPerSkill / officialELanding）を使う。これで CJP画面の「Med」行・会場ディスプレイと同じ値になる
 * （シンクロの平均・数える審判の人数・A/B パネルの区別も、CJP の計算のまま）。
 * 保存値の無い古いデータだけ、審判の入力から中間2名の合計で近似する。
 * @param {object} res  result document data
 * @returns {{ skills: Array<number|null>, land: number|null }}
 */
export function skillEDeductions(res) {
  if (Array.isArray(res?.officialEPerSkill) && res.officialEPerSkill.length) {
    return {
      skills: Array.from({ length: 10 }, (_, i) => res.officialEPerSkill[i] ?? null),
      land: res.officialELanding ?? null,
    };
  }
  const judges = Object.values(res?.execution?.judges || {});
  if (judges.length === 0) return { skills: Array(10).fill(null), land: null };
  const approx = vals => {
    const filled = vals.filter(v => v !== null && v !== undefined);
    return filled.length === 0 ? null : filled.length === 1 ? filled[0] : middle2(filled).sum;
  };
  return {
    skills: Array.from({ length: 10 }, (_, i) => approx(judges.map(j => (j.deductions || [])[i] ?? null))),
    land: approx(judges.map(j => j.landing ?? null)),
  };
}

/** 技ごとのE減点の表示（CJP画面の「Med」行と同じ）: 個人は10倍の整数、シンクロは10倍の小数第2位。値が無ければ empty */
export function fmtSkillEDed(v, synchro, empty = '−') {
  if (v === null || v === undefined) return empty;
  return synchro ? (v * 10).toFixed(2) : String(Math.round(v * 10));
}
