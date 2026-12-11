import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { initializeFirestore, memoryLocalCache, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js";

const firebaseConfig = {
  apiKey: "AIzaSyBhSJsTmnzBCFrHuXuB8zGUTiQauOS96m4",
  authDomain: "trampoline-dd-test.firebaseapp.com",
  projectId: "trampoline-dd-test",
  storageBucket: "trampoline-dd-test.firebasestorage.app",
  messagingSenderId: "722487617244",
  appId: "1:722487617244:web:9ae10218c36c82763af619",
  measurementId: "G-47B0W81CKZ"
};

// App Check（reCAPTCHA v3）: このサイトの画面から来た読み書きかどうかを、Firebase が確かめられるようにする。
// Firebase の管理画面で「適用（enforce）」をオンにすると、確かめられない読み書き（このサイト以外の道具から直接送ったものなど）は断られる。
// サイトキーは公開してよい値（秘密鍵は Firebase の管理画面にだけ入れる）。空のあいだは App Check を使わない。
const APP_CHECK_SITE_KEY = '';

const isLocalDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const useEmulator = isLocalDev && !!new URLSearchParams(location.search).get('emulator');

const app = initializeApp(firebaseConfig);
if (APP_CHECK_SITE_KEY && !useEmulator) {
  // 手元（localhost）では reCAPTCHA の代わりに「デバッグトークン」を使う。初回はブラウザのコンソールにトークンが出るので、
  // Firebase の管理画面（App Check → アプリ → デバッグトークンを管理）に登録すると、手元からも本番を読み書きできる。
  if (isLocalDev) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
}
// memoryLocalCache: IndexedDB を一切使わずメモリのみでキャッシュ
// → iOS Safari プライベートモードで IndexedDB が制限される環境でもクラッシュしない
const db = initializeFirestore(app, { localCache: memoryLocalCache() });

// 手元の確認用: localhost のときだけ、URL に ?emulator=1 を付けると、本番ではなく Firestore エミュレータ（127.0.0.1:8081。8080 は Qira が使うので避けている）を読み書きする
if (useEmulator) connectFirestoreEmulator(db, '127.0.0.1', 8081);

// auth（Google認証）は firebase-auth.js の読み込み・初期化コストが伴うため、
// 実際に認証を使うページ用に firebase-auth-config.js へ分離した。db しか使わない
// ページ（審判入力画面など）はこのファイルを import しても auth 関連は一切読み込まれない。
export { app, db, isLocalDev };
