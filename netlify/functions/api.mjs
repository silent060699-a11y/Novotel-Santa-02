import { getStore } from "@netlify/blobs";
import { createHash, randomInt } from "node:crypto";

// ===== DANH SÁCH NGƯỜI CHƠI (không đổi thứ tự sau khi đã có người chơi) =====
const PLAYERS = ["Mr. Phạm Sơn Tùng","Mr. Lâm Duy Hoàng","Mr. Thái Phước Vũ","Ms. Lê Thị Quỳnh Thảo","Ms. Đỗ Thị Hòa","Ms. Trần Thị Bích Hằng","Mr. Nguyễn Hữu Chiến","Mr. Tô Quang Trung","Mr. Nguyễn Văn Bảo","Mr. Lê Duy Cường","Ms. Vương Cẩm Tú","Mr. Phạm Văn Lộc","Mr. Nguyễn Thế Anh","Mr. Nguyễn Đức Thông"];
// =============================================================================

export const config = { path: "/api/*" };
// false: bảng tiến độ CHỈ cho biết ai đã/chưa bốc, máy chủ không gửi tên người nhận ra ngoài (giữ bí mật).
// true: hiện công khai ai tặng quà cho ai.
const SHOW_PAIRS = false;
const N = PLAYERS.length;

// Đọc mã quản trị: thử process.env trước, rồi tới Netlify.env
const adminKey = () => {
  let k = process.env.ADMIN_KEY;
  if (!k && typeof Netlify !== "undefined" && Netlify.env) { try { k = Netlify.env.get("ADMIN_KEY"); } catch (e) {} }
  return String(k || "").trim();
};

// Dữ liệu vẫn nằm ở store "santa", khóa "state" với cấu trúc { wishes, draws } như bản cũ => không mất dữ liệu.
const store = getStore({ name: "santa", consistency: "strong" });

// ---------- Tiện ích ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NO_STORE = { "Cache-Control": "no-store" };
// Dữ liệu dùng chung (danh sách, bảng tiến độ): cho CDN của Netlify giữ vài giây để giảm tải khi nhiều người mở cùng lúc
const CDN_SHORT = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Netlify-CDN-Cache-Control": "public, s-maxage=4, stale-while-revalidate=10",
};
const CDN_LONG = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Netlify-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
};
const json = (o, s = 200, h = NO_STORE) => Response.json(o, { status: s, headers: h });

// Thử lại khi Blobs gặp lỗi tạm thời (mạng, quá tải)
async function withRetry(fn, n = 3) {
  let last;
  for (let i = 0; i < n; i++) {
    try { return await fn(); }
    catch (e) { last = e; await sleep(120 * (i + 1) + Math.random() * 180); }
  }
  throw last;
}

// Mã quản trị lưu dưới dạng băm SHA-256. Biến ADMIN_KEY của Netlify, nếu có, vẫn dùng được.
const ADMIN_HASH = "32d6ef105063103c4487a53bc7b6f18e7b37b43deacf2457e5e4faa745341f7d";
const sha256 = (t) => createHash("sha256").update(String(t)).digest("hex");
function adminDenied(k) {
  const key = adminKey(), given = String(k || "").trim();
  if (!key && !ADMIN_HASH) return json({ error: "no_key" }, 503);
  if ((key && given === key) || (ADMIN_HASH && sha256(given) === ADMIN_HASH)) return null;
  return json({ error: "forbidden" }, 403);
}
const okIdx = (p) => Number.isInteger(p) && p >= 0 && p < N;

function normalize(st) {
  const s = st && typeof st === "object" ? st : {};
  if (!s.wishes || typeof s.wishes !== "object") s.wishes = {};
  if (!s.draws || typeof s.draws !== "object") s.draws = {};
  return s;
}

// Đọc-sửa-ghi an toàn khi nhiều người bấm cùng lúc:
// - ghi có điều kiện (etag): nếu có người ghi trước thì đọc lại và làm lại, không bao giờ ghi đè mất dữ liệu của người khác
// - chờ ngẫu nhiên giữa các lần thử để mọi người không đụng nhau liên tục
// - nếu không có gì thay đổi thì không ghi (giảm tranh chấp)
// - dừng trước khi Netlify cắt hàm (10 giây) để trả lỗi "busy" gọn gàng, trình duyệt sẽ tự thử lại
// LƯU Ý: cần @netlify/blobs >= 10 (bản 8.x bỏ qua onlyIfMatch/onlyIfNew nên ghi đè lẫn nhau => mất lượt bốc).
const MAX_TRIES = 60, DEADLINE_MS = 8000;
async function update(fn) {
  const t0 = Date.now();
  for (let i = 0; i < MAX_TRIES && Date.now() - t0 < DEADLINE_MS; i++) {
    const r = await withRetry(() => store.getWithMetadata("state", { type: "json" }));
    const st = normalize(r ? r.data : null);
    const out = fn(st);
    if (out && out.error) return out;
    if (out && out.skip) { delete out.skip; return out; }
    const opts = r && r.etag ? { onlyIfMatch: r.etag } : { onlyIfNew: true };
    const w = await withRetry(() => store.setJSON("state", st, opts));
    if (w && w.modified === true) return out;      // ghi thành công, chắc chắn không đè ai
    if (w && w.modified === false) {                // có người ghi trước mình: đọc lại và làm lại
      await sleep(10 + Math.random() * Math.min(60 * (i + 1), 450));
      continue;
    }
    // Thư viện không trả về "modified" => bản cũ, không có ghi có điều kiện. Dừng để khỏi mất dữ liệu âm thầm.
    console.error("@netlify/blobs quá cũ: setJSON không hỗ trợ onlyIfMatch/onlyIfNew. Hãy dùng bản >= 10.");
    return { error: "no_cas" };
  }
  return { error: "busy" };
}
async function read() {
  return normalize(await withRetry(() => store.get("state", { type: "json" })));
}

export default async (req) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, "");
  try {
    // Kiểm tra nhanh máy chủ. Thêm ?deep=1 để kiểm tra luôn kho dữ liệu.
    if (route === "health") {
      const out = { adminKeySet: !!adminKey(), adminHashSet: !!ADMIN_HASH, players: N };
      if (url.searchParams.get("deep")) {
        const t0 = Date.now();
        const st = await read();
        out.store = "ok";
        out.drawCount = Object.keys(st.draws).length;
        out.wishCount = Object.keys(st.wishes).length;
        out.ms = Date.now() - t0;
        // Tự kiểm tra ghi có điều kiện: casOk phải là true thì mới an toàn khi nhiều người bốc cùng lúc
        await store.delete("cas-test");
        const a = await store.setJSON("cas-test", { x: 1 }, { onlyIfNew: true });
        const b = await store.setJSON("cas-test", { x: 2 }, { onlyIfNew: true });
        out.casOk = a?.modified === true && b?.modified === false;
        await store.delete("cas-test");
      }
      return json(out);
    }

    if (route === "players") return json({ players: PLAYERS }, 200, CDN_LONG);

    if (route === "me") {
      const p = parseInt(url.searchParams.get("p"), 10);
      if (!okIdx(p)) return json({ error: "bad" }, 400);
      const st = await read();
      const giver = Object.keys(st.draws).find((g) => st.draws[g] === p);
      return json({
        drawn: st.draws[p] !== undefined,
        to: st.draws[p] ?? null,
        myWish: st.wishes[p] || "",
        santaWish: giver !== undefined ? st.wishes[giver] || "" : null,
        wishCount: Object.keys(st.wishes).length,
        drawCount: Object.keys(st.draws).length,
      });
    }

    // Bảng trạng thái: đã/chưa bốc (và ai tặng ai nếu SHOW_PAIRS = true)
    if (route === "status") {
      const st = await read();
      return json({ list: PLAYERS.map((name, i) => ({
        name, drawn: st.draws[i] !== undefined, wished: !!st.wishes[i],
        to: SHOW_PAIRS && st.draws[i] !== undefined ? PLAYERS[st.draws[i]] : null,
      })) }, 200, CDN_SHORT);
    }

    if (req.method !== "POST") return json({ error: "method" }, 405);
    const body = await req.json().catch(() => ({}));

    if (route === "wish") {
      const p = body.p, wish = String(body.wish || "").trim().slice(0, 300);
      if (!okIdx(p) || !wish) return json({ error: "bad" }, 400);
      const r = await update((st) => {
        if (st.wishes[p] === wish) return { ok: true, skip: true };
        st.wishes[p] = wish;
        return { ok: true };
      });
      return json(r, r.error ? 503 : 200);
    }

    if (route === "draw") {
      const g = body.p;
      if (!okIdx(g)) return json({ error: "bad" }, 400);
      const r = await update((st) => {
        // Đã bốc rồi thì trả đúng kết quả cũ, không ghi gì thêm (bấm nhiều lần vẫn an toàn)
        if (st.draws[g] !== undefined) return { to: st.draws[g], skip: true };
        const taken = new Set(Object.values(st.draws));
        const avail = [];
        for (let i = 0; i < N; i++) {
          if (i === g || taken.has(i)) continue;
          // tránh kẹt: không để người bốc cuối chỉ còn lại chính mình
          const GL = [], RL = [];
          for (let j = 0; j < N; j++) {
            if (j !== g && st.draws[j] === undefined) GL.push(j);
            if (j !== i && !taken.has(j)) RL.push(j);
          }
          if (GL.length === 1 && RL.length === 1 && GL[0] === RL[0]) continue;
          avail.push(i);
        }
        if (!avail.length) return { error: "none" };
        const to = avail[randomInt(avail.length)];
        st.draws[g] = to;
        return { to };
      });
      return json(r, r.error ? 503 : 200);
    }

    if (route === "results") {
      const denied = adminDenied(body.key);
      if (denied) return denied;
      const st = await read();
      return json({ ok: true, list: PLAYERS.map((name, i) => ({
        name, to: st.draws[i] !== undefined ? PLAYERS[st.draws[i]] : null, wish: st.wishes[i] || "",
      })) });
    }

    if (route === "reset") {
      const denied = adminDenied(body.key);
      if (denied) return denied;
      // Lưu bản sao dữ liệu hiện tại trước khi xóa, phòng bấm nhầm
      const cur = await withRetry(() => store.get("state", { type: "json" }));
      if (cur) await withRetry(() => store.setJSON("backup-last", { savedAt: new Date().toISOString(), state: cur }));
      await withRetry(() => store.setJSON("state", { wishes: {}, draws: {} }));
      return json({ ok: true });
    }
    return json({ error: "notfound" }, 404);
  } catch (e) {
    // Ghi lỗi thật vào Function log của Netlify, trả về "detail" để dễ tìm nguyên nhân
    const detail = String((e && e.message) || e);
    console.error("api error on route '" + route + "':", e);
    return json({ error: "server", detail }, 500);
  }
};
