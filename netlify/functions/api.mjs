// API del Moodboard Day Out 2026 · Foods × McCormick
// Persistencia: Netlify Blobs (store "dayout-moodboard")
//   m/<id>            metadata de cada aporte (JSON: nombre, área, "Gracias a FOODS por…")
//   p/<id>/thumb|full fotos (binario)
//   d/<id>            elementos decorativos (JSON)
//   di/<id>           imagen de un elemento decorativo (binario)
//   settings          configuración del tablero (JSON)
//   log/<id>          registro permanente de cada respuesta (no se borra al borrar fotos)
import { getStore } from "@netlify/blobs";

const ADMIN_FALLBACK = "FoodsArgentina"; // se puede reemplazar con la variable de entorno ADMIN_KEY
const DEFAULTS = {
  title: "Juntos le damos sabor al futuro",
  subtitle: "Together, we shape the future of flavor",
  limit: 140, moderation: false, autotour: true, pin: "mix", chaos: 0.6, speed: 1, defaultDecor: true,
};
const MAX_FULL = 2 * 1024 * 1024, MAX_THUMB = 400 * 1024, MAX_DECOR = 1536 * 1024;
const ID_RE = /^[0-9]{15}-[a-f0-9]{8}$/;

const env = (k) => {
  try { const v = globalThis.Netlify?.env?.get(k); if (v) return String(v).trim(); } catch {}
  return String(process.env[k] || "").trim();
};
const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const num = (v, min, max, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const newId = () => String(Date.now()).padStart(15, "0") + "-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const toAB = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

function decodeImage(dataUrl, max) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const b = Buffer.from(m[2], "base64");
  if (!b.length || b.length > max) return null;
  const ok = m[1] === "jpeg" ? b[0] === 0xff && b[1] === 0xd8
    : m[1] === "png" ? b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e
    : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";
  return ok ? { buf: b, type: "image/" + m[1] } : null;
}

// Cache en memoria por etag (evita releer los 140 JSON en cada consulta)
const memo = new Map();
async function readPrefix(store, prefix) {
  const { blobs } = await store.list({ prefix });
  blobs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const rows = await Promise.all(blobs.map(async (b) => {
    const c = memo.get(b.key);
    if (c && b.etag && c.etag === b.etag) return c.data;
    const d = await store.get(b.key, { type: "json" });
    memo.set(b.key, { etag: b.etag, data: d });
    return d;
  }));
  return rows.filter(Boolean);
}
async function getSettings(store) {
  const s = await store.get("settings", { type: "json" });
  return { ...DEFAULTS, ...(s || {}) };
}
async function deletePrefix(store, prefix) {
  const { blobs } = await store.list({ prefix });
  await Promise.all(blobs.map((b) => store.delete(b.key)));
  blobs.forEach((b) => memo.delete(b.key));
  return blobs.length;
}

// Registro permanente de respuestas (para el reporte en Excel)
async function logPut(store, entry) {
  try { await store.setJSON(`log/${entry.id}`, entry); } catch (e) { console.error("log", e); }
}
async function logPatch(store, id, patch) {
  try {
    const prev = (await store.get(`log/${id}`, { type: "json" })) || (await store.get(`m/${id}`, { type: "json" }));
    if (!prev) return;
    await store.setJSON(`log/${id}`, { ...prev, ...patch });
  } catch (e) { console.error("log", e); }
}
const logFrom = (meta, source) => ({ id: meta.id, name: meta.name, area: meta.area, thanks: meta.thanks, challenge: meta.challenge, at: meta.at, status: meta.status, source });

// Límite básico por IP (generoso: en el evento muchos comparten el mismo wifi)
const hits = new Map();
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 40;
}

function sanitizeDecor(b, prev = {}) {
  const type = b.type === "note" ? "note" : "logo";
  const d = {
    id: prev.id, type,
    x: num(b.x, -20, 110, prev.x ?? 5), y: num(b.y, -20, 110, prev.y ?? 5),
    w: num(b.w, 2, 60, prev.w ?? 10), rot: num(b.rot, -180, 180, prev.rot ?? 0),
    z: b.z === "back" ? "back" : "front",
    text: clean(b.text ?? prev.text, 140), color: ["yellow", "green", "pink", "blue"].includes(b.color) ? b.color : prev.color || "yellow",
    hasImg: !!prev.hasImg, v: prev.v || 0, src: prev.src || "",
  };
  if (typeof b.src === "string" && /^[a-z0-9\-_.]+\.(png|jpe?g|webp|svg)$/i.test(b.src)) d.src = b.src;
  return d;
}

export default async (req, context) => {
  const store = getStore({ name: "dayout-moodboard", consistency: "strong" });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
  const ADMIN = env("ADMIN_KEY") || ADMIN_FALLBACK;
  const CODE = env("EVENT_CODE").toUpperCase();
  const isAdmin = req.headers.get("x-admin-key") === ADMIN;
  const q = (k) => url.searchParams.get(k) || "";

  try {
    // ---------- Imágenes ----------
    if (path === "photo" && req.method === "GET") {
      const id = q("id"), size = q("size") === "full" ? "full" : "thumb";
      if (!ID_RE.test(id)) return json({ error: "Foto inválida." }, 400);
      const r = await store.getWithMetadata(`p/${id}/${size}`, { type: "arrayBuffer" });
      if (!r || !r.data) return new Response("No encontrada", { status: 404 });
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }
    if (path === "decor-img" && req.method === "GET") {
      const id = q("id");
      if (!ID_RE.test(id)) return json({ error: "Imagen inválida." }, 400);
      const r = await store.getWithMetadata(`di/${id}`, { type: "arrayBuffer" });
      if (!r || !r.data) return new Response("No encontrada", { status: 404 });
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/png", "cache-control": "public, max-age=31536000, immutable" } });
    }

    // ---------- Estado ----------
    if (path === "state" && req.method === "GET") {
      const [settings, all, decor] = await Promise.all([getSettings(store), readPrefix(store, "m/"), readPrefix(store, "d/")]);
      const items = isAdmin ? all : all.filter((x) => x.status === "ok");
      const body = { items, decor, settings, needsCode: CODE.length > 0, admin: isAdmin, total: all.length };
      const sig = fnv(JSON.stringify(body));
      if (q("since") === sig) return json({ same: true, sig });
      return json({ ...body, sig });
    }

    // ---------- Nuevo aporte (participantes) ----------
    if (path === "submit" && req.method === "POST") {
      if (Number(req.headers.get("content-length") || 0) > 5_000_000) return json({ error: "La foto es muy pesada." }, 413);
      const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || "x";
      if (limited(ip)) return json({ error: "Demasiados envíos seguidos. Esperá un minuto y probá de nuevo." }, 429);
      let b; try { b = await req.json(); } catch { return json({ error: "Formato inválido." }, 400); }
      if (clean(b.website, 50)) return json({ ok: true, status: "ok", id: "" });
      if (CODE && clean(b.code, 20).toUpperCase() !== CODE) return json({ error: "El código del evento no es correcto." }, 403);
      const r = { name: clean(b.name, 60), challenge: clean(b.challenge, 180), thanks: clean(b.thanks, 140), area: clean(b.area, 40) };
      if (r.name.length < 3) return json({ error: "Escribí tu nombre y apellido." }, 400);
      if (b.consent !== true) return json({ error: "Necesitamos tu consentimiento para mostrar la foto." }, 400);
      const full = decodeImage(b.full, MAX_FULL), thumb = decodeImage(b.thumb, MAX_THUMB);
      if (!full || !thumb) return json({ error: "La foto no es válida o supera los 2 MB." }, 400);

      const [settings, all] = await Promise.all([getSettings(store), readPrefix(store, "m/")]);
      const dup = all.find((x) => x.name.toLowerCase() === r.name.toLowerCase() && (r.challenge ? (x.challenge || "").toLowerCase() === r.challenge.toLowerCase() : Date.now() - (x.at || 0) < 120_000));
      if (dup) return json({ ok: true, id: dup.id, status: dup.status, duplicate: true, position: all.filter((x) => x.status === "ok").findIndex((x) => x.id === dup.id) + 1 });
      if (all.length >= settings.limit) {
        await logPut(store, { id: newId(), ...r, at: Date.now(), status: "full", source: "participante" });
        return json({ error: `¡El tablero ya está completo con ${settings.limit} fotos!` }, 409);
      }

      const id = newId();
      await store.set(`p/${id}/full`, toAB(full.buf), { metadata: { type: full.type } });
      await store.set(`p/${id}/thumb`, toAB(thumb.buf), { metadata: { type: thumb.type } });
      const meta = { id, ...r, at: Date.now(), status: settings.moderation ? "pending" : "ok", tilt: null };
      await store.setJSON(`m/${id}`, meta);
      await logPut(store, logFrom(meta, "participante"));
      const position = meta.status === "ok" ? all.filter((x) => x.status === "ok").length + 1 : 0;
      return json({ ok: true, id, status: meta.status, position }, 201);
    }

    // ---------- Organizador ----------
    if (path.startsWith("admin/")) {
      if (!isAdmin) return json({ error: "Clave de organizador incorrecta." }, 401);
      const action = path.slice(6);

      if (action === "check") return json({ ok: true });

      if (action === "item" && req.method === "POST") {
        let b; try { b = await req.json(); } catch { return json({ error: "Formato inválido." }, 400); }
        if (b.id) {
          if (!ID_RE.test(b.id)) return json({ error: "Aporte inválido." }, 400);
          const prev = await store.get(`m/${b.id}`, { type: "json" });
          if (!prev) return json({ error: "El aporte ya no existe." }, 404);
          const next = { ...prev };
          if (b.name !== undefined) next.name = clean(b.name, 60) || prev.name;
          if (b.challenge !== undefined) next.challenge = clean(b.challenge, 180) || prev.challenge;
          if (b.thanks !== undefined) next.thanks = clean(b.thanks, 140);
          if (b.area !== undefined) next.area = clean(b.area, 40);
          if (b.tilt !== undefined) next.tilt = b.tilt === null || b.tilt === "" ? null : num(b.tilt, -30, 30, 0);
          if (b.status === "ok" || b.status === "pending") next.status = b.status;
          await store.setJSON(`m/${b.id}`, next);
          await logPatch(store, b.id, { name: next.name, area: next.area, thanks: next.thanks, challenge: next.challenge, status: next.status, editedAt: Date.now() });
          return json({ ok: true, item: next });
        }
        const r = { name: clean(b.name, 60), challenge: clean(b.challenge, 180), thanks: clean(b.thanks, 140), area: clean(b.area, 40) };
        if (r.name.length < 2) return json({ error: "Falta el nombre." }, 400);
        const full = decodeImage(b.full, MAX_FULL), thumb = decodeImage(b.thumb, MAX_THUMB);
        if (!full || !thumb) return json({ error: "Foto inválida o mayor a 2 MB." }, 400);
        const id = newId();
        await store.set(`p/${id}/full`, toAB(full.buf), { metadata: { type: full.type } });
        await store.set(`p/${id}/thumb`, toAB(thumb.buf), { metadata: { type: thumb.type } });
        const meta = { id, ...r, at: Date.now(), status: "ok", tilt: null };
        await store.setJSON(`m/${id}`, meta);
        await logPut(store, logFrom(meta, "organizador"));
        return json({ ok: true, item: meta }, 201);
      }

      if (action === "item" && req.method === "DELETE") {
        if (q("all")) {
          const cur = await readPrefix(store, "m/"), now = Date.now();
          await Promise.all(cur.map((x) => logPatch(store, x.id, { status: "deleted", deletedAt: now })));
          const n = await deletePrefix(store, "m/"); await deletePrefix(store, "p/"); return json({ ok: true, deleted: n });
        }
        const id = q("id"); if (!ID_RE.test(id)) return json({ error: "Aporte inválido." }, 400);
        await logPatch(store, id, { status: "deleted", deletedAt: Date.now() });
        await Promise.all([store.delete(`m/${id}`), store.delete(`p/${id}/full`), store.delete(`p/${id}/thumb`)]);
        memo.delete(`m/${id}`);
        return json({ ok: true });
      }

      // Registro completo de respuestas (incluye borradas y las que no entraron)
      if (action === "log" && req.method === "GET") {
        const [log, cur] = await Promise.all([readPrefix(store, "log/"), readPrefix(store, "m/")]);
        const byId = new Map(log.map((x) => [x.id, x]));
        // Aportes anteriores al registro: se suman con su estado actual
        cur.forEach((x) => { if (!byId.has(x.id)) byId.set(x.id, logFrom(x, "")); else byId.set(x.id, { ...byId.get(x.id), status: x.status }); });
        const entries = [...byId.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
        return json({ entries });
      }
      if (action === "log" && req.method === "DELETE") {
        const n = await deletePrefix(store, "log/");
        return json({ ok: true, deleted: n });
      }

      if (action === "decor" && req.method === "POST") {
        let b; try { b = await req.json(); } catch { return json({ error: "Formato inválido." }, 400); }
        let prev = {};
        if (b.id) {
          if (!ID_RE.test(b.id)) return json({ error: "Elemento inválido." }, 400);
          prev = (await store.get(`d/${b.id}`, { type: "json" })) || {};
        }
        const d = sanitizeDecor(b, prev);
        d.id = prev.id || newId();
        if (b.img) {
          const im = decodeImage(b.img, MAX_DECOR);
          if (!im) return json({ error: "Logo inválido o muy pesado (máx. 1,5 MB)." }, 400);
          await store.set(`di/${d.id}`, toAB(im.buf), { metadata: { type: im.type } });
          d.hasImg = true; d.v = Date.now(); d.src = "";
        }
        if (d.type === "logo" && !d.hasImg && !d.src) return json({ error: "Falta la imagen del logo." }, 400);
        await store.setJSON(`d/${d.id}`, d);
        return json({ ok: true, decor: d });
      }

      if (action === "decor" && req.method === "DELETE") {
        if (q("all")) { const n = await deletePrefix(store, "d/"); await deletePrefix(store, "di/"); return json({ ok: true, deleted: n }); }
        const id = q("id"); if (!ID_RE.test(id)) return json({ error: "Elemento inválido." }, 400);
        await Promise.all([store.delete(`d/${id}`), store.delete(`di/${id}`)]);
        memo.delete(`d/${id}`);
        return json({ ok: true });
      }

      if (action === "settings" && req.method === "POST") {
        let b; try { b = await req.json(); } catch { return json({ error: "Formato inválido." }, 400); }
        const cur = await getSettings(store);
        const next = {
          title: b.title !== undefined ? clean(b.title, 80) || DEFAULTS.title : cur.title,
          subtitle: b.subtitle !== undefined ? clean(b.subtitle, 120) : cur.subtitle,
          limit: b.limit !== undefined ? Math.round(num(b.limit, 1, 500, 140)) : cur.limit,
          moderation: b.moderation !== undefined ? !!b.moderation : cur.moderation,
          autotour: b.autotour !== undefined ? !!b.autotour : cur.autotour,
          pin: ["pin", "tape", "mix"].includes(b.pin) ? b.pin : cur.pin,
          chaos: b.chaos !== undefined ? num(b.chaos, 0, 1, 0.6) : cur.chaos,
          speed: b.speed !== undefined ? num(b.speed, 0.4, 2.5, 1) : cur.speed,
          defaultDecor: b.defaultDecor !== undefined ? !!b.defaultDecor : cur.defaultDecor,
        };
        await store.setJSON("settings", next);
        return json({ ok: true, settings: next });
      }
    }

    return json({ error: "No encontrado." }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "Error del servidor. Probá de nuevo en unos segundos." }, 500);
  }
};

export const config = { path: "/api/*" };
