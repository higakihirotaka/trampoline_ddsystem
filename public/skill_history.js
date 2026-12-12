// 技マスターの編集履歴（skillHistory コレクション）。
// 技マスターは全大会共通で、利用者なら誰でも直せるため、誰が・いつ・どの技を・どう変えたかを残し、1件ずつ元に戻せるようにする。
//   1件 = { at, byEmail, byName, action, skillId, symbol, before, after, note }
//   action: add（追加）/ edit（編集）/ delete（削除）/ bulk（一括の変更）/ order（並び順）/ restore（元に戻した）
//   before / after は、変わった項目だけ（追加は after に全部、削除は before に全部）。並び順は { 技ID: displayOrder }。
import { collection, doc, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

/** 履歴に残す項目（updatedAt などは残さない） */
export const SKILL_FIELDS = ['symbol', 'displaySymbol', 'dd', 'isTriple', 'dJudgeOnly', 'direction', 'somersaultType', 'note', 'symbolEn', 'noteEn', 'displayOrder'];

const BOOL_FIELDS = new Set(['isTriple', 'dJudgeOnly']);

export function pickSkill(s) {
    const o = {};
    if (!s) return o;
    for (const k of SKILL_FIELDS) if (s[k] !== undefined) o[k] = s[k];
    return o;
}

/** before → after で変わった項目だけを、両方の形で返す。何も変わっていなければ null */
export function diffSkill(before, after) {
    const b = pickSkill(before), a = pickSkill(after);
    // 「項目なし」と「空」（文字は ''、チェックは false）は同じとみなす（編集画面は、触っていない項目も空で保存するため）
    const norm = (k, v) => v ?? (BOOL_FIELDS.has(k) ? false : k === 'dd' || k === 'displayOrder' ? null : '');
    const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter(k => JSON.stringify(norm(k, b[k])) !== JSON.stringify(norm(k, a[k])));
    if (!keys.length) return null;
    const bb = {}, aa = {};
    keys.forEach(k => { bb[k] = b[k] ?? null; aa[k] = a[k] ?? null; });
    return { before: bb, after: aa };
}

/**
 * 履歴を書く（失敗しても技マスターの保存は止めない。コンソールに警告だけ出す）。
 * entries: [{ action, skillId, symbol, before, after, note }]
 */
export async function logSkillChanges(db, user, entries) {
    const list = entries.filter(Boolean);
    if (!list.length || !user) return;
    const byEmail = String(user.email || '').toLowerCase();
    try {
        for (let i = 0; i < list.length; i += 400) {
            const b = writeBatch(db);
            list.slice(i, i + 400).forEach(e => b.set(doc(collection(db, 'skillHistory')), {
                at: serverTimestamp(), byEmail, byName: user.displayName || '',
                action: e.action, skillId: e.skillId ?? null, symbol: e.symbol ?? '',
                before: e.before ?? null, after: e.after ?? null, note: e.note ?? '',
            }));
            await b.commit();
        }
    } catch (err) {
        console.warn('技マスターの編集履歴を書けませんでした:', err);
    }
}

export const ACTION_LABEL = { add: '追加', edit: '編集', delete: '削除', bulk: '一括変更', order: '並び順', restore: '元に戻した' };
export const FIELD_LABEL = {
    symbol: 'Symbol', displaySymbol: '表示用', dd: '難度', isTriple: '3回宙', dJudgeOnly: 'D審判のみ', direction: '方向',
    somersaultType: '宙系', note: '注釈', symbolEn: 'Symbol（英）', noteEn: '注釈（英）', displayOrder: '表示順',
};
