import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, setDoc, runTransaction, Timestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { createGradientASCII } from "./gradient-ascii.js";

const db = getFirestore(initializeApp(firebaseConfig));
const $ = id => document.getElementById(id);
const show = id => { document.querySelectorAll("section").forEach(s => s.hidden = s.id !== id); };
createGradientASCII($("bg"));
const MAX_IMG = 550000; // data-URL chars; keeps the encrypted doc under Firestore's 1 MB limit

/* ---------- helpers ---------- */
const b64 = buf => { let s = "", a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64u = buf => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => unb64(s.replace(/-/g, "+").replace(/_/g, "/"));

async function encrypt(obj) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { c: b64(ct), iv: b64(iv), k: b64u(await crypto.subtle.exportKey("raw", key)) };
}
async function decrypt(c, iv, k) {
  const key = await crypto.subtle.importKey("raw", unb64u(k), "AES-GCM", false, ["decrypt"]);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, key, unb64(c));
  return JSON.parse(new TextDecoder().decode(pt));
}

function compress(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let max = 1200, out;
      for (let tries = 0; tries < 8; tries++) {
        const r = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
        const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
        out = cv.toDataURL("image/jpeg", 0.8);
        if (out.length <= MAX_IMG) return resolve({ data: out, ar: cv.width / cv.height });
        max = Math.round(max * 0.75);
      }
      reject(new Error("Image is too large to send."));
    };
    img.onerror = () => reject(new Error("That file isn't a readable image."));
    img.src = url;
  });
}

/* ---------- sender ---------- */
let image = null;
$("text").addEventListener("input", e => $("count").textContent = `${e.target.value.length} / 1000`);
$("img").addEventListener("change", async e => {
  const f = e.target.files[0]; $("err").textContent = ""; image = null; $("fname").textContent = "";
  if (!f) return;
  try { image = await compress(f); $("fname").textContent = f.name; }
  catch (x) { $("err").textContent = x.message; e.target.value = ""; }
});
$("create").addEventListener("click", async () => {
  const text = $("text").value.trim();
  if (!text && !image) { $("err").textContent = "Add a message or an image first."; return; }
  $("create").disabled = true; $("err").textContent = "";
  try {
    const { c, iv, k } = await encrypt({ text, image: image && image.data, ar: image && image.ar });
    const id = b64u(crypto.getRandomValues(new Uint8Array(16)));
    await setDoc(doc(db, "m", id), { c, iv, exp: Timestamp.fromMillis(Date.now() + 7 * 864e5) });
    $("link").value = `${location.origin}${location.pathname}#${id}.${k}`;
    $("to").value = ""; $("merr").textContent = ""; $("text").value = ""; $("img").value = ""; $("fname").textContent = ""; $("count").textContent = "0 / 1000"; image = null;
    show("done");
  } catch (x) { $("err").textContent = "Couldn't create the link. Check your connection and try again."; console.error(x); }
  $("create").disabled = false;
});
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("link").value); } catch { $("link").select(); document.execCommand("copy"); }
  $("copy").textContent = "Copied";
  setTimeout(() => $("copy").textContent = "Copy link", 1800);
});
$("mail").addEventListener("click", () => {
  const to = $("to").value.trim();
  if (!to || !$("to").checkValidity()) { $("merr").textContent = "Enter a valid email address."; return; }
  $("merr").textContent = "";
  const body = `Someone sent you a private message on OneView.\n\nIt can only be opened once, so open it when you're ready:\n${$("link").value}`;
  location.href = `mailto:${to}?subject=${encodeURIComponent("A private message for you")}&body=${encodeURIComponent(body)}`;
});
$("again").addEventListener("click", () => show("compose"));
$("new").addEventListener("click", () => { history.replaceState(null, "", location.pathname); show("compose"); });

/* ---------- recipient ---------- */
const gone = (title, msg) => { immersive = false; exitFull(); $("gone-title").textContent = title; $("gone-msg").textContent = msg; show("gone"); };

$("view").addEventListener("click", async () => {
  const [id, k] = location.hash.slice(1).split(".");
  immersive = matchMedia("(pointer: coarse)").matches;
  if (immersive) enterFull(); // must run inside the tap
  $("view").disabled = true; $("gerr").textContent = "";
  try {
    // Read and delete in one atomic transaction: only one viewer can ever succeed.
    const data = await runTransaction(db, async tx => {
      const ref = doc(db, "m", id), snap = await tx.get(ref);
      if (!snap.exists()) return null;
      tx.delete(ref);
      return snap.data();
    });
    history.replaceState(null, "", location.pathname); // wipe the key from the address bar
    if (!data) return gone("This link no longer works.", "The message was already opened, or it expired.");
    const m = await decrypt(data.c, data.iv, k);
    render(m);
  } catch (x) {
    console.error(x);
    $("gerr").textContent = "Something went wrong. Check your connection and try again.";
    immersive = false; exitFull(); $("view").disabled = false;
  }
});

function render(m) {
  const box = $("content"); box.replaceChildren();
  if (m.text) { const d = document.createElement("div"); d.className = "msg"; d.textContent = m.text; box.append(d); }
  if (m.image) { const p = document.createElement("div"); p.className = "pic"; p.style.setProperty("--ar", m.ar || 1.33); p.style.backgroundImage = `url(${m.image})`; box.append(p); }
  $("reveal").classList.toggle("full", immersive); document.body.classList.toggle("hold", immersive);
  show("reveal"); armProtection();
}
$("close").addEventListener("click", () => closeMsg());

/* ---------- mobile immersive mode ---------- */
let immersive = false;
const root = document.documentElement;
const enterFull = () => { try { (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root, { navigationUI: "hide" })?.catch?.(() => {}); } catch {} };
const exitFull = () => { try { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} };
const closeMsg = () => { $("content").replaceChildren(); disarm(); gone("Message closed.", "It's gone for good and can't be opened again."); };
const hold = on => () => { if (immersive && !$("reveal").hidden) document.body.classList.toggle("touching", on); };
$("reveal").addEventListener("pointerdown", hold(true));
["pointerup", "pointercancel", "pointerleave", "touchend"].forEach(t => $("reveal").addEventListener(t, hold(false)));
document.addEventListener("fullscreenchange", () => { if (immersive && !document.fullscreenElement && !$("reveal").hidden) closeMsg(); });

/* ---------- deterrents (browsers can't truly block screenshots) ---------- */
const block = e => { if ($("reveal").hidden) return; e.preventDefault(); };
const keys = e => {
  if ($("reveal").hidden) return;
  const k = e.key.toLowerCase();
  if (k === "printscreen" || (e.ctrlKey || e.metaKey) && ["c", "x", "s", "p", "a", "u"].includes(k) || (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(k))) {
    e.preventDefault(); try { navigator.clipboard.writeText(""); } catch {}
    document.body.classList.add("veiled"); setTimeout(() => document.hasFocus() && document.body.classList.remove("veiled"), 1500);
  }
};
const veil = () => document.body.classList.add("veiled");
const unveil = () => { if (document.hasFocus() && !document.hidden) document.body.classList.remove("veiled"); };
function armProtection() {
  ["contextmenu", "copy", "cut", "dragstart", "selectstart"].forEach(t => document.addEventListener(t, block));
  document.addEventListener("keydown", keys); document.addEventListener("keyup", keys);
  window.addEventListener("blur", veil); window.addEventListener("focus", unveil);
  document.addEventListener("visibilitychange", () => document.hidden ? veil() : unveil());
}
function disarm() {
  ["contextmenu", "copy", "cut", "dragstart", "selectstart"].forEach(t => document.removeEventListener(t, block));
  document.removeEventListener("keydown", keys); document.removeEventListener("keyup", keys);
  window.removeEventListener("blur", veil); window.removeEventListener("focus", unveil);
  document.body.classList.remove("hold", "touching");
  document.body.classList.remove("veiled");
}

/* ---------- start ---------- */
const h = location.hash.slice(1);
show(/^[\w-]{20,}\.[\w-]{40,}$/.test(h) ? "gate" : "compose");
