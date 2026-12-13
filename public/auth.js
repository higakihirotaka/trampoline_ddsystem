import { db, isLocalDev } from "./firebase-config.js";
import { auth, useAuthEmulator } from "./firebase-auth-config.js";
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { doc, getDoc, setDoc, collection, getDocs, query, where, writeBatch, serverTimestamp, deleteField } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { getTournament } from "./cache.js";

// --- 権限 ---
// システム管理者（1人だけ）。firestore.rules の isOwner と同じ UID
export const OWNER_UID = 'uAmSUZPKqBa6T3i4X5tabNmgJ4v1';

// 手元（localhost）では、ログインなしで全部使える（?authemu=1 のときだけ、Auth エミュレータで本当にログインする）
const devBypass = isLocalDev && !useAuthEmulator;
const DEV_USER = { displayName: 'Dev User', email: 'dev@local.dev', uid: 'dev-uid' };
const DEV_ACCESS = { uid: 'dev-uid', email: 'dev@local.dev', owner: true, legacy: false, staff: true, grants: {} };

const ACCESS_TTL_MS = 2 * 60 * 1000;   // 権限の読み直しは2分ごと（同じタブの中で画面を移るたびに読まないように）
const accessKey = uid => `access:${uid}`;

/** 権限を捨てて、次に読み直させる（大会を作ったあと・権限管理で変えたあと） */
export function clearAccessCache() {
    Object.keys(sessionStorage).filter(k => k.startsWith('access:')).forEach(k => sessionStorage.removeItem(k));
}

/**
 * ログインしている人の権限を読む。
 * { uid, email, owner, legacy（旧管理者: 全大会）, staff（利用者）, staffName, grants: { 大会ID: 期限のミリ秒 | null } }
 */
export async function loadAccess(user, { fresh = false } = {}) {
    if (devBypass) return DEV_ACCESS;
    if (!user) return null;
    if (!fresh) {
        try {
            const c = JSON.parse(sessionStorage.getItem(accessKey(user.uid)) || 'null');
            if (c && Date.now() - c.at < ACCESS_TTL_MS) return c.a;
        } catch { /* 読めなければ読み直す */ }
    }
    const email = String(user.email || '').toLowerCase();
    const owner = user.uid === OWNER_UID;
    const [adm, st, gs] = await Promise.all([
        getDoc(doc(db, 'admins', user.uid)).catch(() => null),
        email ? getDoc(doc(db, 'staff', email)).catch(() => null) : null,
        email ? getDocs(query(collection(db, 'grants'), where('email', '==', email))).catch(() => null) : null,
    ]);
    const grants = {};
    gs?.docs.forEach(d => {
        const g = d.data();
        grants[g.eventId] = g.until?.toMillis ? g.until.toMillis() : null;
    });
    const a = { uid: user.uid, email, owner, legacy: !!adm?.exists(), staff: !!st?.exists(), staffName: st?.data?.()?.name || '', grants };
    sessionStorage.setItem(accessKey(user.uid), JSON.stringify({ at: Date.now(), a }));
    recordLogin(user);
    return a;
}

// ログインの記録（権限管理ページで、旧管理者のメールアドレスを確かめるため）。1つのタブで1回だけ（書けたときに印を付ける）
function recordLogin(user) {
    const email = String(user?.email || '').toLowerCase();
    if (!email || sessionStorage.getItem('loginRecorded:' + user.uid)) return Promise.resolve();
    return setDoc(doc(db, 'users', user.uid), { email, name: user.displayName || '', lastLoginAt: serverTimestamp() })
        .then(() => sessionStorage.setItem('loginRecorded:' + user.uid, '1'))
        .catch(e => console.warn('ログインの記録を書けませんでした:', e));
}

/** 全大会を編集できるか（システム管理者・旧管理者） */
export const isAllEvents = a => !!(a && (a.owner || a.legacy));
/** 管理画面を使えるか（大会に関係なく） */
export const canUseAdmin = a => !!(a && (a.owner || a.legacy || a.staff));
/** その大会を編集できるか（期限切れの権限は無効） */
export function canEditEvent(a, eventId) {
    if (!a) return false;
    if (isAllEvents(a)) return true;
    if (!a.staff || !eventId || !(eventId in a.grants)) return false;
    const until = a.grants[eventId];
    return until == null || Date.now() < until;
}

export { isLocalDev };

// 権限のない人がログインしたとき: 利用の申請を出しておく（1回だけ）。'requested' | 'pending' | 'declined'
async function fileAccessRequest(user) {
    const ref = doc(db, 'accessRequests', user.uid);
    const cur = await getDoc(ref).catch(() => null);
    if (cur?.exists()) return cur.data().status === 'declined' ? 'declined' : 'pending';
    await setDoc(ref, { uid: user.uid, email: String(user.email || '').toLowerCase(), name: user.displayName || '', requestedAt: serverTimestamp(), status: 'pending' });
    return 'requested';
}

export async function loginWithGoogle() {
    try {
        const result = await signInWithPopup(auth, new GoogleAuthProvider());
        await afterSignIn(result.user);
    } catch (error) {
        console.error("Login failed:", error);
        alert('ログインに失敗しました。');
    }
}

// ログインした直後: 使える人は大会一覧へ。使えない人は申請を出して、ログイン画面に案内を出す
export async function afterSignIn(user) {
    const a = await loadAccess(user, { fresh: true });
    await recordLogin(user);   // 画面を移る前に書き終える（移ると書き込みが途中で止まる）
    if (canUseAdmin(a)) {
        const params = new URLSearchParams(window.location.search);
        params.delete('reason');
        const qs = params.toString();
        window.location.href = 'admin_index.html' + (qs ? '?' + qs : '');
        return;
    }
    let state = 'pending';
    try { state = await fileAccessRequest(user); } catch (e) { console.error('申請の送信に失敗:', e); state = 'error'; }
    await signOut(auth);
    clearAccessCache();
    const params = new URLSearchParams(window.location.search);
    params.set('reason', state);
    window.location.href = 'admin_login.html?' + params.toString();
}

export function logout() {
    clearAccessCache();
    signOut(auth).then(() => { window.location.href = 'admin_login.html'; });
}

// 権限のない大会を開いたとき: 画面の中身を、案内に差し替える
function showNoEventAccess(user) {
    document.title = 'この大会の権限がありません';
    document.body.innerHTML = `
      <div style="font-family:'Hiragino Sans','Noto Sans JP','Yu Gothic UI',Meiryo,sans-serif;max-width:520px;margin:12vh auto;padding:32px 28px;background:#fff;border:1px solid #e4e7eb;border-radius:12px;color:#1b2430;line-height:1.7;">
        <h1 style="font-size:1.25rem;margin:0 0 10px;">この大会を編集する権限がありません</h1>
        <p style="margin:0 0 6px;color:#5c6876;">${String(user.email || '').replace(/[<>&]/g, '')} でログインしています。</p>
        <p style="margin:0 0 20px;color:#5c6876;">この大会を手伝う場合は、システム管理者に権限を付けてもらってください。期限つきの権限は、期限を過ぎると使えなくなります。</p>
        <a href="admin_index.html" style="display:inline-block;padding:9px 20px;background:#2563c9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600;">大会一覧に戻る</a>
        <button id="na-logout" style="margin-left:8px;padding:8px 16px;border:1px solid #d0d5dc;background:#fff;border-radius:6px;cursor:pointer;font:inherit;">別のアカウントでログイン</button>
      </div>`;
    document.getElementById('na-logout').onclick = logout;
}

/**
 * 管理画面の入口。ログインしていて、管理画面を使える人だけ callback(user, access) を呼ぶ。
 * URL に ?event= がある画面では、その大会の権限も確かめる（無ければ案内を出して止める）。
 */
export function ensureAdmin(callback) {
    if (devBypass) {
        callback(DEV_USER, DEV_ACCESS);
        return;
    }
    onAuthStateChanged(auth, async (user) => {
        if (!user) { window.location.href = 'admin_login.html?reason=not_admin'; return; }
        const a = await loadAccess(user);
        if (!canUseAdmin(a)) { window.location.href = 'admin_login.html?reason=not_admin'; return; }
        const eventId = new URLSearchParams(location.search).get('event');
        if (eventId && !canEditEvent(a, eventId)) { showNoEventAccess(user); return; }
        callback(user, a);
    });
}

// ensureAdmin()と違い、管理者でなくてもログイン画面へリダイレクトしない版。
// event.html等、通常は選手（未ログイン）が見るページで、from=admin等の
// パラメータがある時だけ管理者向けUIを追加で出したい場合に使う。URL の ?event= の大会を編集できるかで決める
export function checkIfAdmin(callback) {
    if (devBypass) { callback(true); return; }
    onAuthStateChanged(auth, async (user) => {
        if (!user) { callback(false); return; }
        const a = await loadAccess(user).catch(() => null);
        const eventId = new URLSearchParams(location.search).get('event');
        callback(eventId ? canEditEvent(a, eventId) : canUseAdmin(a));
    });
}

// --- Firestore & Data Functions ---

export async function getTournaments() {
    const snap = await getDocs(collection(db, "tournaments"));
    // サーバーにつながらないと、Firestore は手元のキャッシュ（このページでは空）を返す。
    // そのまま「大会がありません」と出さないよう、エラーにする
    if (snap.metadata?.fromCache) throw new Error('サーバーにつながりませんでした（オフライン扱い）');
    return snap.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .sort((a, b) => {
            const da = a.startDate || a.start_date || '';
            const db_ = b.startDate || b.start_date || '';
            if (da > db_) return -1;
            if (da < db_) return 1;
            // startDateが同じ or 両方なし → 作成日時の新しい順
            const ca = a.createdAt?.seconds ?? 0;
            const cb = b.createdAt?.seconds ?? 0;
            return cb - ca;
        });
}

export async function getTournamentDetails(tournamentId, opts) {
    if (!tournamentId) return null;
    // cache.js 経由（メモリ + sessionStorage 10分TTL）。opts.fresh でキャッシュを使わない
    return await getTournament(tournamentId, opts);
}

// Firestore writeBatch は1コミット500件上限のため、450件ずつ分割してコミット
async function commitInChunks(ops) {
    const CHUNK = 450;
    for (let i = 0; i < ops.length; i += CHUNK) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK).forEach(fn => fn(batch));
        await batch.commit();
    }
}

export async function bulkSaveSubmissions(eventId, submissions, skillIds) {
    if (!eventId || !submissions?.length || !skillIds?.length) {
        return { success: false, message: "データが不足しています。" };
    }
    // 1件のsubmissionにつき書込は2つ（submissionsドキュメント＋選手ドキュメントの済フラグ）
    // なので、1closure=1書込になるようflatMapする（commitInChunksの450件チャンクが
    // Firestoreの1バッチ500書込上限を超えないようにするため）。
    const ops = submissions.flatMap(sub => {
        const subId = `${eventId}_${sub.athleteId}_${sub.round}`;
        return [
            batch => batch.set(doc(db, "submissions", subId), {
                eventId, athleteId: sub.athleteId, round: sub.round, skills: skillIds,
                checkStatus: 0, updatedAt: serverTimestamp()
            }, { merge: true }),
            // entry.html の submitRoutine() と同じく選手ドキュメント側にも済フラグを反映する。
            // event.html等の一覧が submissions コレクション全件取得ではなくこのフラグだけを見て
            // 済/未判定できるようにするため。revisionCount は書かないので、card_history.html の
            // 「一括/旧」判定（revisionCountの有無で一括登録か選手本人の提出かを見分ける仕組み）
            // には影響しない。
            batch => batch.update(doc(db, "tournaments", eventId, "athletes", sub.athleteId), {
                [`submissions.${sub.round}`]: 0
            })
        ];
    });
    try {
        await commitInChunks(ops);
        return { success: true, message: `${submissions.length}件の構成を一括登録しました。` };
    } catch (e) {
        return { success: false, message: `一括登録中にエラー: ${e.message}` };
    }
}

export async function bulkClearSubmissions(eventId, submissions) {
    if (!eventId || !submissions?.length) {
        return { success: false, message: "削除対象がありません。" };
    }
    const ops = submissions.flatMap(sub => {
        const subId = `${eventId}_${sub.athleteId}_${sub.round}`;
        return [
            batch => batch.delete(doc(db, "submissions", subId)),
            batch => batch.update(doc(db, "tournaments", eventId, "athletes", sub.athleteId), {
                [`submissions.${sub.round}`]: deleteField()
            })
        ];
    });
    try {
        await commitInChunks(ops);
        return { success: true, message: `${submissions.length}件の構成を削除しました。` };
    } catch (e) {
        return { success: false, message: `削除中にエラー: ${e.message}` };
    }
}
