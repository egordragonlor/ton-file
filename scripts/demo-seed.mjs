#!/usr/bin/env node
/**
 * Seeds a clearly-labelled DEMO catalogue (is_demo = true) so reviewers can
 * explore the marketplace and test checkout in Telegram's test environment.
 *
 *   npm run demo:seed            create/refresh demo data
 *   npm run demo:seed -- --clean remove all demo data
 *
 * Demo products are only listed when NEXT_PUBLIC_DEMO_MODE=true.
 * The demo creator uses telegram_id -1 (impossible for a real Telegram user).
 */
import { readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const rid = (n = 10) => randomBytes(16).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, n);
const must = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

async function clean() {
  const { data: demo } = await db.from("products").select("id, product_files(storage_path), product_images(storage_path)").eq("is_demo", true);
  for (const p of demo ?? []) {
    await db.storage.from("product-files").remove(p.product_files.map((f) => f.storage_path));
    await db.storage.from("product-images").remove(p.product_images.map((f) => f.storage_path));
  }
  const ids = (demo ?? []).map((p) => p.id);
  if (ids.length) {
    const { count } = await db.from("orders").select("id", { count: "exact", head: true }).in("product_id", ids);
    if (count) {
      await db.from("products").update({ status: "unpublished" }).in("id", ids);
      console.log(`Demo products have ${count} test orders — unpublished instead of deleted.`);
      return;
    }
    await db.from("bundle_items").delete().in("bundle_id", ids);
    await db.from("products").delete().in("id", ids);
  }
  console.log(`Removed ${ids.length} demo products.`);
}

function cover(title, a, b, shape) {
  const shapes = {
    cube: `<g fill="none" stroke="white" stroke-opacity=".8" stroke-width="3"><path d="M320 120 440 185v130l-120 65-120-65V185z" fill="white" fill-opacity=".08"/><path d="M200 185l120 65 120-65M320 250v130"/></g>`,
    bars: Array.from({ length: 11 }, (_, i) => `<rect x="${90 + i * 42}" y="${300 - i * 16}" width="26" height="${60 + i * 16}" rx="5" fill="white" fill-opacity="${0.15 + i * 0.06}"/>`).join(""),
    rings: Array.from({ length: 5 }, (_, i) => `<circle cx="320" cy="250" r="${50 + i * 32}" fill="none" stroke="white" stroke-opacity="${0.9 - i * 0.15}" stroke-width="5" stroke-dasharray="${200 + i * 60} 80"/>`).join(""),
  }[shape];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="640" height="480" fill="url(#g)"/><circle cx="120" cy="90" r="160" fill="white" fill-opacity=".06"/><circle cx="560" cy="420" r="200" fill="white" fill-opacity=".05"/>${shapes}
  <text x="32" y="448" font-family="Helvetica, Arial" font-size="22" font-weight="700" fill="white" fill-opacity=".85">${title.replace(/&/g, "&amp;")}</text>
  <rect x="520" y="24" width="96" height="30" rx="15" fill="#fbbf24"/><text x="568" y="45" text-anchor="middle" font-family="Helvetica, Arial" font-size="15" font-weight="800" fill="#000">DEMO</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function samplePdf(title) {
  const text = `TON FILE demo product: ${title}. This file was delivered after a verified Telegram Stars payment.`;
  const stream = `BT /F1 14 Tf 50 780 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

function sampleCube() {
  let s = 'TITLE "TON FILE Demo Warm"\nLUT_3D_SIZE 2\n';
  for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) s += `${Math.min(1, r * 1.05).toFixed(4)} ${g.toFixed(4)} ${(b * 0.92).toFixed(4)}\n`;
  return Buffer.from(s);
}

const DEMO = [
  { title: "Cinematic LUT Pack — Demo", cat: "presets", price: 1, colors: ["#4c1d95", "#2563eb"], shape: "bars", files: [["Demo_Warm.cube", sampleCube, "text/plain"], ["Read_me.pdf", samplePdf, "application/pdf"]], featured: true,
    desc: "Sample product for reviewers. Contains a tiny .cube LUT and a PDF. Priced at 1 Star — use Telegram's test environment to pay." },
  { title: "Low-poly Crate — Demo", cat: "3d", price: 2, colors: ["#0f172a", "#7c3aed"], shape: "cube", files: [["Crate_notes.pdf", samplePdf, "application/pdf"]], featured: true,
    desc: "Demo 3D listing. The file is a PDF stand-in so the demo stays small." },
  { title: "Motion Type Toolkit — Demo", cat: "motion", price: 3, colors: ["#082f49", "#0ea5e9"], shape: "rings", files: [["Toolkit_guide.pdf", samplePdf, "application/pdf"]], featured: false,
    desc: "Demo motion-design product used to show categories, search and the checkout flow." },
];

async function seed() {
  // demo creator (telegram_id -1 can never belong to a real user)
  let { data: creator } = await db.from("profiles").select("id").eq("telegram_id", -1).maybeSingle();
  if (!creator) creator = must(await db.from("profiles").insert({ telegram_id: -1, first_name: "TON FILE", last_name: "Demo", username: null, referral_code: `demo${rid(4)}` }).select("id").single());
  await db.from("creator_profiles").upsert({ profile_id: creator.id, handle: "tonfile_demo", display_name: "TON FILE Demo Studio", bio: "Sample products for reviewers. Payments only in Telegram's test environment.", is_verified: true });

  const { data: cats } = await db.from("categories").select("id, slug");
  const catId = Object.fromEntries((cats ?? []).map((c) => [c.slug, c.id]));
  const created = [];
  for (const d of DEMO) {
    const { data: existing } = await db.from("products").select("id").eq("creator_id", creator.id).eq("title", d.title).maybeSingle();
    if (existing) {
      created.push(existing.id);
      continue;
    }
    const p = must(await db.from("products").insert({
      creator_id: creator.id, slug: rid(10), title: d.title, description: d.desc, category_id: catId[d.cat] ?? null,
      price_stars: d.price, status: "published", is_demo: true, is_featured: d.featured, published_at: new Date().toISOString(),
    }).select("id").single());
    const imgPath = `${p.id}/${rid(16)}.png`;
    must(await db.storage.from("product-images").upload(imgPath, await cover(d.title.replace(" — Demo", ""), d.colors[0], d.colors[1], d.shape), { contentType: "image/png" }));
    const publicUrl = db.storage.from("product-images").getPublicUrl(imgPath).data.publicUrl;
    must(await db.from("product_images").insert({ product_id: p.id, storage_path: imgPath, public_url: publicUrl, sort: 0 }));
    for (const [name, make, mime] of d.files) {
      const buf = make(d.title);
      const ext = name.split(".").pop();
      const path = `${creator.id}/${p.id}/${rid(20)}.${ext}`;
      must(await db.storage.from("product-files").upload(path, buf, { contentType: mime }));
      must(await db.from("product_files").insert({
        product_id: p.id, storage_path: path, original_name: name, extension: ext, mime_type: mime, size_bytes: buf.length,
        scan_status: "clean", scan_note: "Generated demo file", uploaded_at: new Date().toISOString(),
      }));
    }
    created.push(p.id);
    console.log(`✓ ${d.title}`);
  }
  // demo bundle of the first two products
  const bundleTitle = "Starter Bundle — Demo";
  const { data: hasBundle } = await db.from("products").select("id").eq("creator_id", creator.id).eq("title", bundleTitle).maybeSingle();
  if (!hasBundle && created.length >= 2) {
    const b = must(await db.from("products").insert({
      creator_id: creator.id, slug: rid(10), title: bundleTitle, description: "Demo bundle: buying it unlocks both included products.",
      category_id: catId.templates ?? null, price_stars: 2, status: "published", is_bundle: true, is_demo: true, published_at: new Date().toISOString(),
    }).select("id").single());
    must(await db.from("bundle_items").insert(created.slice(0, 2).map((product_id) => ({ bundle_id: b.id, product_id }))));
    console.log(`✓ ${bundleTitle}`);
  }
  console.log("\nDemo data ready. Set NEXT_PUBLIC_DEMO_MODE=true to show it in the catalogue.");
}

(process.argv.includes("--clean") ? clean() : seed()).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
