/**
 * Firebase Auth 初期化（認証を使うページだけがこれを import する）
 *
 * firebase-auth.js（Google認証・セッション永続化などを含むSDK本体）の取得・初期化コストは
 * 認証が実際に必要なページ（管理画面・CJP画面など）だけに払わせたい。
 * db しか使わないページ（審判入力の D/E/T・HD 画面や選手入力画面など）が
 * firebase-config.js を import しても、このファイルは読み込まれない。
 */
import { app, isLocalDev } from "./firebase-config.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

const auth = getAuth(app);

// 手元の確認用: localhost で URL に ?authemu=1 を付けると、本物の Google ではなく Auth エミュレータ（127.0.0.1:9099）でログインする
// （権限の確認を、手元で、いろいろな人の立場で試すため。?emulator=1 と一緒に使う）
const useAuthEmulator = isLocalDev && !!new URLSearchParams(location.search).get('authemu');
if (useAuthEmulator) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

export { auth, useAuthEmulator };
