// リンク先がこのアプリの画面なら、ルーターに渡せるパス（'/cases/1?tab=all'）を返す。よそなら null
export function inAppPath(href: string, origin: string, base: string): string | null {
  const url = new URL(href, origin);
  const root = base.replace(/\/$/, '');
  if (url.origin !== origin || (url.pathname !== root && !url.pathname.startsWith(`${root}/`))) return null;
  return `${url.pathname.slice(root.length) || '/'}${url.search}${url.hash}`;
}
