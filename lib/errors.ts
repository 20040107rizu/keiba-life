// lib/errors.ts
// 画面に出すエラー文。Firebase の英語のエラー（「Firebase: Error (auth/…)」）はそのまま見せず、日本語の案内にする（v16.28）
const codeOf = (e: unknown) => (e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : '');
const MESSAGES: [RegExp, string][] = [
  [/network-request-failed|unavailable|deadline-exceeded|offline/, '通信できませんでした。電波の良いところでもう一度お試しください。'],
  [/invalid-credential|invalid-login-credentials|user-not-found|wrong-password|invalid-email/, '引き継ぎコードが違います。もう一度確かめてください。'],
  [/credential-already-in-use|email-already-in-use|provider-already-linked/, 'このコードはすでに別のセーブで使われています。'],
  [/too-many-requests|resource-exhausted|quota/, '回数が多すぎます。しばらくしてからもう一度お試しください。'],
  [/operation-not-allowed|admin-restricted|unauthorized-domain/, 'いまは使えません。しばらくしてからもう一度お試しください。'],
  [/requires-recent-login|user-token-expired|user-disabled/, 'もう一度アプリを開き直してからお試しください。'],
  [/permission-denied|unauthenticated/, '保存できませんでした。アプリを開き直してからもう一度お試しください。'],
];
/** エラーを画面用の日本語に。こちらで用意した日本語のエラーはそのまま、Firebase などの英語のエラーは案内文か fallback に */
export function friendlyError(e: unknown, fallback = 'うまくいきませんでした。もう一度お試しください。'): string {
  const code = codeOf(e);
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const key = code || (/Firebase|auth\/|firestore\//.test(message) ? message : '');
  if (key) return MESSAGES.find(([re]) => re.test(key))?.[1] ?? fallback;
  // 日本語を含むメッセージは自前のもの
  return message && /[\u3040-\u30ff\u4e00-\u9fff]/.test(message) ? message : fallback;
}
