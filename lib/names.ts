// lib/names.ts
// 同じ名前のプレイヤーが2人以上いるときだけ、名前のあとに短いID（例「たろう #A3F2」）を付けて見分けられるようにする。
// 名前はリーグ・ランキング・カップ・レース結果で読み込んだものを覚えておく（通信はしない）
const known = new Map<string, string>();
const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
/** ユーザーIDから作る短い印（4文字・英大文字と数字） */
export const nameTag = (userId: string) => userId.replace(/[^0-9a-zA-Z]/g, '').slice(0, 4).toUpperCase();
/** 読み込んだ名前を覚える（userId がないものは無視） */
export function noteNames(people: { userId?: string | null; nickname?: string | null }[]) {
  for (const p of people) if (p.userId && p.nickname) known.set(p.userId, p.nickname);
}
/** 表示する名前：ほかの人と同じ名前なら「名前 #ABCD」 */
export function displayName(userId: string | null | undefined, nickname: string): string {
  if (!userId || !nickname) return nickname;
  const key = norm(nickname);
  for (const [id, name] of known) if (id !== userId && norm(name) === key) return nickname + ' #' + nameTag(userId);
  return nickname;
}
/** テスト用 */
export const clearNames = () => known.clear();
