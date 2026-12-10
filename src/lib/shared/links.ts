/**
 * Deep links. `startapp` reaches the Mini App as `start_param`
 * (allowed: A-Z a-z 0-9 _ -, max 512 chars). Parts are joined with "-":
 *   p_<slug>      product page        (also accepts product_<slug>)
 *   s_<handle>    creator store       (also accepts store_<handle>)
 *   r_<code>      referral code       (also accepts ref_<code>)
 *   d_<token>     freelance deal      (also accepts deal_<token>)
 * e.g. https://t.me/<bot>/<app>?startapp=p_Ab3dE9xYz-r_k3Jd9sQa
 */
export interface StartParams {
  product?: string;
  store?: string;
  ref?: string;
  deal?: string;
}

export function buildStartParam(p: StartParams) {
  const parts: string[] = [];
  if (p.product) parts.push(`p_${p.product}`);
  if (p.store) parts.push(`s_${p.store}`);
  if (p.ref) parts.push(`r_${p.ref}`);
  if (p.deal) parts.push(`d_${p.deal}`);
  return parts.join("-");
}

export function parseStartParam(param: string | null | undefined): StartParams {
  const out: StartParams = {};
  if (!param) return out;
  for (const part of param.split("-")) {
    const m = /^(p|product|s|store|r|ref|d|deal)_([A-Za-z0-9_]{3,32})$/.exec(part);
    if (!m) continue;
    if (m[1].startsWith("d")) out.deal = m[2];
    else if (m[1].startsWith("p")) out.product = m[2];
    else if (m[1].startsWith("s")) out.store = m[2].toLowerCase();
    else out.ref = m[2];
  }
  return out;
}

export function miniAppLink(bot: string, shortName: string | null | undefined, startParam?: string) {
  const base = shortName ? `https://t.me/${bot}/${shortName}` : `https://t.me/${bot}`;
  if (startParam) return `${base}?startapp=${encodeURIComponent(startParam)}`;
  return shortName ? base : `${base}?startapp`;
}
