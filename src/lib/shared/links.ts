/**
 * Deep links. Telegram passes the `startapp` value to the Mini App as
 * `start_param` (allowed chars: A-Z a-z 0-9 _ -, max 512).
 *   file page:            f_<slug>
 *   file page + referral: f_<slug>-r_<code>
 *   referral only:        r_<code>
 */
export function buildStartParam(opts: { slug?: string; ref?: string }) {
  const parts: string[] = [];
  if (opts.slug) parts.push(`f_${opts.slug}`);
  if (opts.ref) parts.push(`r_${opts.ref}`);
  return parts.join("-");
}

export function parseStartParam(param: string | null | undefined): { slug?: string; ref?: string } {
  const out: { slug?: string; ref?: string } = {};
  if (!param) return out;
  for (const part of param.split("-")) {
    const m = /^([fr])_([A-Za-z0-9]{4,32})$/.exec(part);
    if (!m) continue;
    if (m[1] === "f") out.slug = m[2];
    else out.ref = m[2];
  }
  return out;
}

export function miniAppLink(botUsername: string, appShortName: string | undefined | null, startParam?: string) {
  const base = appShortName ? `https://t.me/${botUsername}/${appShortName}` : `https://t.me/${botUsername}`;
  return startParam ? `${base}?startapp=${encodeURIComponent(startParam)}` : appShortName ? base : `${base}?startapp`;
}
