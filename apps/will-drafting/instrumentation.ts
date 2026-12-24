/** 起動時に DB を開いて移行まで済ませる（中身は Node.js 専用なので、別ファイルに分ける） */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('@/src/server/startup')).openAtStartup();
}
