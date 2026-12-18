import { getStore } from "@netlify/blobs";
import { createHash, randomInt } from "node:crypto";

// ===== DANH SÁCH NGƯỜI CHƠI (không đổi thứ tự sau khi đã có người chơi) =====
const PLAYERS = ["Mr. Phạm Sơn Tùng","Mr. Lâm Duy Hoàng","Mr. Thái Phước Vũ","Ms. Lê Thị Quỳnh Thảo","Ms. Đỗ Thị Hòa","Ms. Trần Thị Bích Hằng","Mr. Nguyễn Hữu Chiến","Mr. Tô Quang Trung","Mr. Nguyễn Văn Bảo","Mr. Lê Duy Cường","Ms. Vương Cẩm Tú","Mr. Phạm Văn Lộc","Mr. Nguyễn Thế Anh","Mr. Nguyễn Đức Thông"];
// =============================================================================

export const config = { path: "/api/*" };
// true: bảng tiến độ hiện công khai ai tặng quà cho ai. Đổi thành false để ẩn.
const SHOW_PAIRS = true;
const N = PLAYERS.length;
// Đọc mã quản trị: thử process.env trước, rồi tới Netlify.env
const adminKey = () => {
  let k = process.env.ADMIN_KEY;
  if (!k && typeof Netlify !== "undefined" && Netlify.env) { try { k = Netlify.env.get("ADMIN_KEY"); } catch (e) {} }
  return String(k || "").trim();
};
const store = getStore({ name: "santa", consistency: "strong" });
const json = (o, s = 200) => Response.json(o, { status: s });
// Mã quản trị lưu dưới dạng băm SHA-256 (không ghi thẳng mật khẩu). Biến ADMIN_KEY của Netlify, nếu có, vẫn dùng được.
const ADMIN_HASH = "32d6ef105063103c4487a53bc7b6f18e7b37b43deacf2457e5e4faa745341f7d";
const sha256 = (t) => createHash("sha256").update(String(t)).digest("hex");
function adminDenied(k) {
  const key = adminKey(), given = String(k || "").trim();
  if (!key && !ADMIN_HASH) return json({ error: "no_key" }, 503);
  if ((key && given === key) || (ADMIN_HASH && sha256(given) === ADMIN_HASH)) return null;
  return json({ error: "forbidden" }, 403);
}
const okIdx = (p) => Number.isInteger(p) && p >= 0 && p < N;

// Đọc-sửa-ghi an toàn: nếu hai người bấm cùng lúc thì thử lại
async function update(fn) {
  for (let i = 0; i < 10; i++) {
    const r = await store.getWithMetadata("state", { type: "json" });
    const st = r ? r.data : { wishes: {}, draws: {} };
    const out = fn(st);
    if (out && out.error) return out;
    const opts = r && r.etag ? { onlyIfMatch: r.etag } : { onlyIfNew: true };
    const w = await store.setJSON("state", st, opts);
    if (!w || w.modified !== false) return out;
  }
  return { error: "busy" };
}
async function read() {
  return (await store.get("state", { type: "json" })) || { wishes: {}, draws: {} };
}

export default async (req) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, "");
  try {
    // Kiểm tra nhanh: máy chủ đã nhận ADMIN_KEY chưa (chỉ trả true/false, không lộ mã)
    if (route === "health") return json({ adminKeySet: !!adminKey(), adminHashSet: !!ADMIN_HASH, players: N });

    if (route === "players") return json({ players: PLAYERS });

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

    // Bảng trạng thái: chỉ trả về đã/chưa, không lộ ai tặng ai hay nội dung điều kiện
    if (route === "status") {
      const st = await read();
      return json({ list: PLAYERS.map((name, i) => ({
        name, drawn: st.draws[i] !== undefined, wished: !!st.wishes[i],
        to: SHOW_PAIRS && st.draws[i] !== undefined ? PLAYERS[st.draws[i]] : null,
      })) });
    }

    if (req.method !== "POST") return json({ error: "method" }, 405);
    const body = await req.json().catch(() => ({}));

    if (route === "wish") {
      const p = body.p, wish = String(body.wish || "").trim().slice(0, 300);
      if (!okIdx(p) || !wish) return json({ error: "bad" }, 400);
      const r = await update((st) => { st.wishes[p] = wish; return { ok: true }; });
      return json(r, r.error ? 503 : 200);
    }

    if (route === "draw") {
      const g = body.p;
      if (!okIdx(g)) return json({ error: "bad" }, 400);
      const r = await update((st) => {
        if (st.draws[g] !== undefined) return { to: st.draws[g] };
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
      await store.setJSON("state", { wishes: {}, draws: {} });
      return json({ ok: true });
    }
    return json({ error: "notfound" }, 404);
  } catch (e) {
    // Ghi lỗi thật vào Function log của Netlify và trả về trong "detail" để dễ tìm nguyên nhân
    const detail = String((e && e.message) || e);
    console.error("api error on route '" + route + "':", e);
    return json({ error: "server", detail }, 500);
  }
};
