// 大会ごとの権限（システム管理者・旧管理者・利用者＋大会ごとの権限・申請）を、本物のルールとエミュレータで確かめる。
import test, { before, after, beforeEach } from 'node:test';
import { makeEnv, assertFails, assertSucceeds, F } from './env.mjs';

const OWNER = 'uAmSUZPKqBa6T3i4X5tabNmgJ4v1';   // firestore.rules の isOwner と同じ
let t, owner, staff, staff2, outsider;
const ctx = (uid, email) => t.env.authenticatedContext(uid, { email, email_verified: true }).firestore();
const past = () => F.Timestamp.fromDate(new Date(Date.now() - 86400000));
const future = () => F.Timestamp.fromDate(new Date(Date.now() + 86400000));

before(async () => {
  t = await makeEnv('demo-trampoline-perm');
  owner = ctx(OWNER, 'owner@example.com');
  staff = ctx('s1', 'staff@example.com');
  staff2 = ctx('s2', 'staff2@example.com');
  outsider = ctx('o1', 'outsider@example.com');
});
after(async () => { await t.env.cleanup(); });
beforeEach(async () => {
  await t.clear();
  await t.seed(async db => {
    await F.setDoc(F.doc(db, 'tournaments', 'E1'), { name: '大会1' });
    await F.setDoc(F.doc(db, 'tournaments', 'E2'), { name: '大会2' });
    await F.setDoc(F.doc(db, 'results', 'E1_A1_pre1'), { eventId: 'E1', athleteId: 'A1', round: 'pre1' });
    await F.setDoc(F.doc(db, 'results', 'E2_A1_pre1'), { eventId: 'E2', athleteId: 'A1', round: 'pre1' });
    await F.setDoc(F.doc(db, 'staff', 'staff@example.com'), { email: 'staff@example.com', name: 'S' });
    await F.setDoc(F.doc(db, 'staff', 'staff2@example.com'), { email: 'staff2@example.com', name: 'S2' });
    await F.setDoc(F.doc(db, 'grants', 'E1__staff@example.com'), { eventId: 'E1', email: 'staff@example.com', until: null });
  });
});

test('利用者: 権限のある大会だけ編集できる（大会・選手・下のデータ・得点）', async () => {
  await assertSucceeds(F.updateDoc(F.doc(staff, 'tournaments', 'E1'), { venue: 'x' }));
  await assertSucceeds(F.setDoc(F.doc(staff, 'tournaments', 'E1', 'athletes', 'A1'), { name1: 'a' }));
  await assertSucceeds(F.setDoc(F.doc(staff, 'tournaments', 'E1', 'live', 'venue'), { venueScreen: 'logo' }));
  await assertSucceeds(F.setDoc(F.doc(staff, 'results', 'E1_A1_pre1'), { tof: 10, published: true }, { merge: true }));
  await assertSucceeds(F.setDoc(F.doc(staff, 'results', 'E1_A2_pre1'), { eventId: 'E1', athleteId: 'A2', round: 'pre1' }));
  await assertSucceeds(F.deleteDoc(F.doc(staff, 'results', 'E1_A2_pre1')));

  await assertFails(F.updateDoc(F.doc(staff, 'tournaments', 'E2'), { venue: 'x' }));
  await assertFails(F.setDoc(F.doc(staff, 'tournaments', 'E2', 'athletes', 'A1'), { name1: 'a' }));
  await assertFails(F.setDoc(F.doc(staff, 'results', 'E2_A1_pre1'), { tof: 10 }, { merge: true }));
  await assertFails(F.setDoc(F.doc(staff, 'results', 'E2_A9_pre1'), { eventId: 'E2', athleteId: 'A9', round: 'pre1' }));
  await assertFails(F.setDoc(F.doc(staff, 'results', 'E1_A1_pre1'), { eventId: 'E2' }, { merge: true }));   // 大会の付け替え
  await assertFails(F.deleteDoc(F.doc(staff, 'tournaments', 'E1')));   // 大会の削除はシステム管理者だけ
});

test('利用者: 期限切れの権限・利用者から外された人・権限のない利用者は編集できない', async () => {
  await t.seed(db => F.setDoc(F.doc(db, 'grants', 'E1__staff@example.com'), { eventId: 'E1', email: 'staff@example.com', until: past() }));
  await assertFails(F.updateDoc(F.doc(staff, 'tournaments', 'E1'), { venue: 'x' }));
  await t.seed(db => F.setDoc(F.doc(db, 'grants', 'E1__staff@example.com'), { eventId: 'E1', email: 'staff@example.com', until: future() }));
  await assertSucceeds(F.updateDoc(F.doc(staff, 'tournaments', 'E1'), { venue: 'y' }));
  await t.seed(db => F.deleteDoc(F.doc(db, 'staff', 'staff@example.com')));
  await assertFails(F.updateDoc(F.doc(staff, 'tournaments', 'E1'), { venue: 'z' }));
  await assertFails(F.updateDoc(F.doc(staff2, 'tournaments', 'E1'), { venue: 'z' }));
  await assertFails(F.updateDoc(F.doc(outsider, 'tournaments', 'E1'), { venue: 'z' }));
  // メールアドレスを確かめていないログインは、利用者として扱わない
  const unverified = t.env.authenticatedContext('s1', { email: 'staff@example.com', email_verified: false }).firestore();
  await t.seed(db => F.setDoc(F.doc(db, 'staff', 'staff@example.com'), { email: 'staff@example.com' }));
  await assertFails(F.updateDoc(F.doc(unverified, 'tournaments', 'E1'), { venue: 'z' }));
});

test('利用者: 大会を新しく作ると、同じまとめ書きで自分の権限を作れる。ほかの形の権限は作れない', async () => {
  const newRef = F.doc(F.collection(staff2, 'tournaments'));
  const b = F.writeBatch(staff2);
  b.set(newRef, { name: '新しい大会' });
  b.set(F.doc(staff2, 'grants', `${newRef.id}__staff2@example.com`), { eventId: newRef.id, email: 'staff2@example.com', until: null, grantedAt: F.serverTimestamp(), grantedBy: 'creator' });
  await assertSucceeds(b.commit());
  await assertSucceeds(F.updateDoc(newRef, { venue: 'x' }));

  // 権限なしで大会だけ作る
  await assertFails(F.setDoc(F.doc(F.collection(staff2, 'tournaments')), { name: 'x' }));
  // 既にある大会への権限を、自分で作る
  await assertFails(F.setDoc(F.doc(staff2, 'grants', 'E2__staff2@example.com'), { eventId: 'E2', email: 'staff2@example.com', until: null, grantedBy: 'creator' }));
  // 期限つき・他人の権限
  const r2 = F.doc(F.collection(staff2, 'tournaments'));
  const b2 = F.writeBatch(staff2);
  b2.set(r2, { name: 'y' });
  b2.set(F.doc(staff2, 'grants', `${r2.id}__staff@example.com`), { eventId: r2.id, email: 'staff@example.com', until: null, grantedBy: 'creator' });
  await assertFails(b2.commit());
  // 利用者でない人は作れない
  const r3 = F.doc(F.collection(outsider, 'tournaments'));
  const b3 = F.writeBatch(outsider);
  b3.set(r3, { name: 'z' });
  b3.set(F.doc(outsider, 'grants', `${r3.id}__outsider@example.com`), { eventId: r3.id, email: 'outsider@example.com', until: null, grantedBy: 'creator' });
  await assertFails(b3.commit());
});

test('利用者: 大会の複製のような、200件のまとめ書きもできる', async () => {
  const b = F.writeBatch(staff);
  for (let i = 0; i < 200; i++) b.set(F.doc(staff, 'results', `E1_X${i}_pre1`), { eventId: 'E1', athleteId: `X${i}`, round: 'pre1', tof: 10 });
  await assertSucceeds(b.commit());
  const b2 = F.writeBatch(staff);
  for (let i = 0; i < 200; i++) b2.set(F.doc(staff, 'tournaments', 'E1', 'athletes', `X${i}`), { name1: `n${i}` });
  await assertSucceeds(b2.commit());
});

test('技マスター: 利用者は直せる・履歴を自分の名前で書ける。利用者でない人はどちらもできない', async () => {
  await assertSucceeds(F.setDoc(F.doc(staff2, 'skillMaster', 'K1'), { name: '技' }));
  await assertSucceeds(F.setDoc(F.doc(staff2, 'meta', 'skillMaster'), { updatedAt: F.serverTimestamp() }));
  await assertSucceeds(F.addDoc(F.collection(staff2, 'skillHistory'), { byEmail: 'staff2@example.com', action: 'edit' }));
  await assertFails(F.addDoc(F.collection(staff2, 'skillHistory'), { byEmail: 'someone@example.com', action: 'edit' }));
  await assertSucceeds(F.getDocs(F.collection(staff2, 'skillHistory')));
  await assertFails(F.setDoc(F.doc(outsider, 'skillMaster', 'K1'), { name: '技' }));
  await assertFails(F.getDocs(F.collection(outsider, 'skillHistory')));
  await assertFails(F.getDocs(F.collection(t.anon, 'skillHistory')));
  await assertSucceeds(F.getDoc(F.doc(t.anon, 'skillMaster', 'K1')));   // 技マスターを読むのは自由のまま
});

test('権限の管理: 書けるのはシステム管理者だけ。本人は自分の分だけ読める。他人やログインなしは読めない', async () => {
  await assertSucceeds(F.setDoc(F.doc(owner, 'staff', 'new@example.com'), { email: 'new@example.com' }));
  await assertSucceeds(F.setDoc(F.doc(owner, 'grants', 'E2__staff@example.com'), { eventId: 'E2', email: 'staff@example.com', until: null }));
  await assertSucceeds(F.getDocs(F.collection(owner, 'staff')));
  await assertSucceeds(F.deleteDoc(F.doc(owner, 'tournaments', 'E2')));

  await assertFails(F.setDoc(F.doc(staff, 'staff', 'x@example.com'), { email: 'x@example.com' }));
  await assertFails(F.updateDoc(F.doc(staff, 'grants', 'E1__staff@example.com'), { until: future() }));
  await assertFails(F.setDoc(F.doc(t.admin, 'staff', 'x@example.com'), { email: 'x@example.com' }));   // 旧管理者も不可
  await assertSucceeds(F.getDoc(F.doc(staff, 'staff', 'staff@example.com')));
  await assertFails(F.getDoc(F.doc(staff, 'staff', 'staff2@example.com')));
  await assertFails(F.getDocs(F.collection(staff, 'staff')));
  await assertSucceeds(F.getDocs(F.query(F.collection(staff, 'grants'), F.where('email', '==', 'staff@example.com'))));
  await assertFails(F.getDocs(F.collection(staff, 'grants')));
  await assertFails(F.getDocs(F.collection(t.anon, 'admins')));   // 管理者の一覧は、もう公開しない
  await assertSucceeds(F.getDoc(F.doc(t.admin, 'admins', 'adm1')));   // 自分の分は読める
  await assertFails(F.getDoc(F.doc(staff, 'admins', 'adm1')));
});

test('旧管理者: 全大会を編集できる。大会の削除・権限の管理はできない', async () => {
  await assertSucceeds(F.updateDoc(F.doc(t.admin, 'tournaments', 'E2'), { venue: 'x' }));
  await assertSucceeds(F.setDoc(F.doc(t.admin, 'results', 'E2_A1_pre1'), { tof: 9 }, { merge: true }));
  await assertSucceeds(F.setDoc(F.doc(F.collection(t.admin, 'tournaments')), { name: 'new' }));
  await assertFails(F.deleteDoc(F.doc(t.admin, 'tournaments', 'E2')));
  await assertFails(F.setDoc(F.doc(t.admin, 'grants', 'E2__a@example.com'), { eventId: 'E2', email: 'a@example.com' }));
});

test('申請: 権限のない人は、自分の申請を1回だけ作れる。書き換え・他人の分・読むのは不可', async () => {
  const req = { uid: 'o1', email: 'outsider@example.com', name: 'O', requestedAt: F.serverTimestamp(), status: 'pending' };
  await assertSucceeds(F.setDoc(F.doc(outsider, 'accessRequests', 'o1'), req));
  await assertSucceeds(F.getDoc(F.doc(outsider, 'accessRequests', 'o1')));
  await assertFails(F.setDoc(F.doc(outsider, 'accessRequests', 'o1'), req));              // 作り直し
  await assertFails(F.updateDoc(F.doc(outsider, 'accessRequests', 'o1'), { status: 'approved' }));
  await assertFails(F.setDoc(F.doc(outsider, 'accessRequests', 'zz'), { ...req, uid: 'zz' }));
  await assertFails(F.setDoc(F.doc(staff2, 'accessRequests', 's2'), { ...req, uid: 's2', email: 'other@example.com' }));
  await assertFails(F.getDocs(F.collection(staff, 'accessRequests')));
  await assertSucceeds(F.getDocs(F.collection(owner, 'accessRequests')));
  await assertSucceeds(F.updateDoc(F.doc(owner, 'accessRequests', 'o1'), { status: 'declined' }));
});

test('ログインの記録（users）: 本人が自分の分だけ書ける。読めるのは本人とシステム管理者', async () => {
  await assertSucceeds(F.setDoc(F.doc(outsider, 'users', 'o1'), { email: 'outsider@example.com', name: 'O', lastLoginAt: F.serverTimestamp() }));
  await assertFails(F.setDoc(F.doc(outsider, 'users', 'o1'), { email: 'fake@example.com', name: 'O', lastLoginAt: F.serverTimestamp() }));
  await assertFails(F.setDoc(F.doc(outsider, 'users', 's1'), { email: 'outsider@example.com', name: 'O', lastLoginAt: F.serverTimestamp() }));
  await assertSucceeds(F.getDocs(F.collection(owner, 'users')));
  await assertFails(F.getDocs(F.collection(staff, 'users')));
});

test('知らないコレクションは、ログインしていても書けない（以前は管理者なら書けた）', async () => {
  await assertFails(F.setDoc(F.doc(staff, 'whatever', 'x'), { a: 1 }));
  await assertFails(F.getDoc(F.doc(t.anon, 'whatever', 'x')));
});
