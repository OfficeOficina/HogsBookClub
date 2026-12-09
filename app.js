import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDoc, onSnapshot,
  query, orderBy, limit, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COLORS = ["#f2b8c6", "#bfe3c9", "#f3e26a", "#a9cbe8", "#f1a766", "#d8d4cb", "#c9b8f0", "#9fd8d2"];
const STAT = { reading: "Reading now", next: "Up next", done: "Finished" };
const YEAR = new Date().getFullYear();

if (!firebaseConfig || !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith("PASTE")) {
  document.body.insertAdjacentHTML("beforeend", '<p class="gate empty">Almost there: paste your Firebase settings into <b>config.js</b> (see README.md).</p>');
  throw new Error("Missing Firebase config");
}
const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);

let me = null, myName = "";
let books = [], booksLoaded = false, members = [], convos = [];
let cur = { type: "home" }, subs = [], tsub = null, openPair = null, openWith = null, globalSubs = [];
let seen = {}; try { seen = JSON.parse(localStorage.getItem("bc-seen") || "{}"); } catch (e) {}
const saveSeen = () => { try { localStorage.setItem("bc-seen", JSON.stringify(seen)); } catch (e) {} };

function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3600); }
function fail(e) { console.error(e); toast(e && e.code === "permission-denied" ? "You don’t have permission to do that." : "Couldn’t save — check your connection and try again."); }
const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const fmt = t => {
  if (!t) return ""; const d = new Date(t), n = new Date();
  const tm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === n.toDateString()) return tm;
  const sameY = d.getFullYear() === n.getFullYear();
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: sameY ? undefined : "numeric" }) + (sameY ? ", " + tm : "");
};
const nm = id => { if (!id) return "Someone"; const m = members.find(x => x.id === id); return (m && m.name) || "Someone"; };
const snapList = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const who = id => `<a href="#p-${esc(id)}">${esc(nm(id))}</a>`;
const initials = n => String(n || "?").trim().split(/\s+/).map(w => w[0] || "").slice(0, 2).join("").toUpperCase() || "?";
const mcol = m => (m && /^#[0-9a-f]{6}$/i.test(m.color || "")) ? m.color : hue(m ? m.id : "x");
const okPhoto = u => typeof u === "string" && u.length < 200000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u);
const avatar = (m, small) => okPhoto(m && m.photo)
  ? `<span class="av${small ? " s" : ""}" aria-hidden="true"><img src="${m.photo}" alt=""></span>`
  : `<span class="av${small ? " s" : ""}" style="background:${mcol(m)}" aria-hidden="true">${esc(initials(m && m.name))}</span>`;
function squarePhoto(file, size = 320) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      let q = 0.85, out = c.toDataURL("image/jpeg", q);
      while (out.length > 180000 && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
      res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bad image")); };
    img.src = url;
  });
}

/* ---------- sign in ---------- */
let creating = false, pendingCreate = false;
function show(which) {
  $("#gate").hidden = which !== "gate"; $("#namegate").hidden = which !== "name";
  $("#app").hidden = which !== "app"; $("#mainnav").hidden = which !== "app"; $("#foot").hidden = which !== "app";
}
const authErr = e => {
  const c = e && e.code || "";
  return c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") ? "Email or password doesn’t match."
    : c.includes("email-already-in-use") ? "That email already has an account — sign in instead."
    : c.includes("weak-password") ? "Use at least 6 characters for the password."
    : c.includes("popup") ? "The sign-in window was closed or blocked." : "Couldn’t sign in. Try again.";
};
$("#g").onclick = async () => { $("#eerr").textContent = ""; try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { $("#eerr").textContent = authErr(e); } };
$("#mode").onclick = () => {
  creating = !creating; $("#nwrap").hidden = !creating;
  $("#es").textContent = creating ? "Create account" : "Sign in with email";
  $("#mode").textContent = creating ? "Already a member? Sign in" : "New here? Create an account";
  $("#ep").autocomplete = creating ? "new-password" : "current-password";
};
$("#reset").onclick = async () => {
  const em = $("#ee").value.trim(); if (!em) { $("#eerr").textContent = "Type your email above first."; return; }
  try { await sendPasswordResetEmail(auth, em); $("#eerr").textContent = "Reset link sent — check your inbox."; } catch (e) { $("#eerr").textContent = authErr(e); }
};
$("#ef").onsubmit = async e => {
  e.preventDefault(); $("#eerr").textContent = "";
  const em = $("#ee").value.trim(), pw = $("#ep").value;
  try {
    if (creating) {
      const name = $("#en").value.trim(); if (!name) { $("#eerr").textContent = "Add your name."; return; }
      pendingCreate = true;
      const cred = await createUserWithEmailAndPassword(auth, em, pw);
      me = cred.user.uid;
      await updateProfile(cred.user, { displayName: name });
      await joinClub(cred.user.uid, name);
      pendingCreate = false; startApp();
    } else await signInWithEmailAndPassword(auth, em, pw);
  } catch (err) { pendingCreate = false; $("#eerr").textContent = authErr(err); if (auth.currentUser && !me) show("gate"); }
};
$("#out").onclick = () => signOut(auth);
$("#nf2").onsubmit = async e => {
  e.preventDefault(); const name = $("#n2").value.trim(); if (!name) return;
  try { await joinClub(me, name); startApp(); } catch (err) { fail(err); }
};
async function joinClub(uid, name) { await setDoc(doc(db, "members", uid), { name: name.slice(0, 60), joinedAt: Date.now() }); myName = name; }

onAuthStateChanged(auth, async u => {
  stop(); globalSubs.forEach(f => f()); globalSubs = [];
  if (!u) { me = null; show("gate"); return; }
  me = u.uid;
  if (pendingCreate) return;
  try {
    const s = await getDoc(doc(db, "members", me));
    if (s.exists()) { myName = s.data().name; startApp(); }
    else if (u.displayName) { await joinClub(me, u.displayName); startApp(); }
    else { $("#n2").value = ""; show("name"); }
  } catch (e) { fail(e); show("gate"); }
});

/* ---------- index ---------- */
function renderIndex() {
  const el = $("#index"); if (!booksLoaded) return;
  if (!books.length) { el.innerHTML = '<p class="empty">No books yet.</p><button class="btn" type="button" data-add>Add the first book</button>'; return; }
  const num = {}; [...books].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach((b, i) => num[b.id] = i + 1);
  const years = [...new Set(books.map(b => b.readIn || YEAR))].sort((a, b) => b - a);
  el.innerHTML = years.map(y => {
    const list = books.filter(b => (b.readIn || YEAR) === y).sort((a, b) => num[b.id] - num[a.id]);
    return `<p class="yr">${esc(y)}</p><ol>${list.map(b => `<li><a href="#b-${esc(b.id)}" class="${cur.id === b.id ? "on" : ""}"><span class="n">${num[b.id]}</span><span>${esc(b.title)}${b.status === "reading" ? ' <span class="now">(now)</span>' : ""}</span></a></li>`).join("")}</ol>`;
  }).join("");
}

/* ---------- routing ---------- */
function stop() { if (cur.cleanup) { try { cur.cleanup(); } catch (e) {} cur.cleanup = null; } subs.forEach(u => u()); subs = []; if (tsub) { tsub(); tsub = null; } cur.N = cur.C = cur.T = cur.P = null; }
function route() {
  if (!me || $("#app").hidden) return;
  const h = location.hash.slice(1); stop();
  document.body.dataset.view = h === "index" ? "index" : h || "home";
  $("#navm").classList.toggle("on", h === "messages"); $("#navc").classList.toggle("on", h === "chat");
  if (h === "messages") return viewMessages();
  if (h === "members") return viewMembers();
  if (h === "chat") return viewChat();
  if (h.startsWith("p-")) return viewProfile(h.slice(2));
  if (h.startsWith("b-")) return viewBook(h.slice(2));
  viewHome();
}
function viewHome() {
  cur = { type: "home" };
  if (!booksLoaded) { $("#view").innerHTML = '<p class="empty">Loading…</p>'; return; }
  if (!books.length) {
    $("#view").innerHTML = `<div class="cover" style="background:${COLORS[2]}"><b>Start the reading list</b><span>Add a book, then everyone can comment and talk about it.</span></div><p style="margin-top:20px"><button class="btn" type="button" data-add>Add a book</button></p>`;
    renderIndex(); return;
  }
  const pick = books.find(b => b.status === "reading") || [...books].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  viewBook(pick.id, true);
}

/* ---------- book ---------- */
function viewBook(id, home) {
  cur = { type: home ? "home" : "book", id }; renderIndex();
  const b = books.find(x => x.id === id), v = $("#view");
  if (!b) { v.innerHTML = booksLoaded ? '<p class="empty">That book isn’t in the index any more. <a href="#">Back</a></p>' : '<p class="empty">Loading…</p>'; return; }
  v.innerHTML = `<div class="cover" id="cv"></div><div id="bh"></div>
  <div class="cols">
   <section aria-labelledby="hc"><h3 id="hc">Comments</h3><div id="notes"><p class="empty">Loading…</p></div>
    <form class="c" id="nf"><label for="nt" style="margin:0">Write about this book</label><textarea id="nt" maxlength="4000" placeholder="What's a hog think?"></textarea><div><button class="btn" type="submit">Post comment</button></div></form></section>
   <section aria-labelledby="hb"><h3 id="hb">Board</h3><div class="log" id="chat"><p class="empty">Loading…</p></div>
    <form class="c row" id="cf"><input type="text" id="ct" maxlength="1000" placeholder="Say something to the group" aria-label="Message the board"><button class="btn" type="submit">Send</button></form></section>
  </div>`;
  renderBookHead();
  let N = [], C = [];
  subs.push(onSnapshot(query(collection(db, "books", id, "notes"), orderBy("at", "asc"), limit(500)), s => { N = snapList(s); renderNotes(N, id); }, fail));
  subs.push(onSnapshot(query(collection(db, "books", id, "chat"), orderBy("at", "asc"), limit(400)), s => { C = snapList(s); renderLog($("#chat"), C); }, fail));
  cur.N = () => renderNotes(N, id); cur.C = () => renderLog($("#chat"), C);
  $("#nf").onsubmit = async e => {
    e.preventDefault(); const ta = $("#nt"), text = ta.value.trim(); if (!text) return; ta.value = "";
    try { await addDoc(collection(db, "books", id, "notes"), { by: me, text, at: Date.now() }); } catch (err) { ta.value = text; fail(err); }
  };
  $("#cf").onsubmit = async e => {
    e.preventDefault(); const i = $("#ct"), text = i.value.trim(); if (!text) return; i.value = "";
    try { await addDoc(collection(db, "books", id, "chat"), { by: me, text, at: Date.now() }); } catch (err) { i.value = text; fail(err); }
  };
}
function renderBookHead() {
  const b = books.find(x => x.id === cur.id); if (!b || !$("#bh")) return;
  const num = [...books].sort((a, c) => (a.createdAt || 0) - (c.createdAt || 0)).findIndex(x => x.id === b.id) + 1;
  const cv = $("#cv"); cv.style.background = /^#[0-9a-f]{6}$/i.test(b.color || "") ? b.color : hue(b.id);
  cv.innerHTML = `<i>No. ${num}</i><b>${esc(b.title)}</b><span>${esc(b.author)}</span>`;
  $("#bh").innerHTML = `<h1>${esc(b.title)}</h1><h2>${esc(b.author)}${b.published ? ", " + esc(b.published) : ""} — read in ${esc(b.readIn || YEAR)}</h2>
  ${b.blurb ? `<p class="blurb">${esc(b.blurb)}</p>` : ""}
  <p class="credit">Added by ${who(b.addedBy)}${b.createdAt ? " · " + esc(fmt(b.createdAt)) : ""}</p>
  <div class="status" role="group" aria-label="Status">${Object.entries(STAT).map(([k, v]) => `<button class="l" type="button" data-st="${k}" aria-pressed="${b.status === k}">${v}</button>`).join("")}
  ${b.addedBy === me ? '<button class="l" type="button" id="delb" style="margin-inline-start:auto;color:var(--mute)">Delete book</button>' : ""}</div>`;
  $("#bh").querySelectorAll("[data-st]").forEach(x => x.onclick = async () => {
    if (b.status === x.dataset.st) return;
    try { await updateDoc(doc(db, "books", b.id), { status: x.dataset.st }); } catch (e) { fail(e); }
  });
  const d = $("#delb");
  if (d) d.onclick = async () => {
    if (d.dataset.arm) { try { await deleteDoc(doc(db, "books", b.id)); location.hash = ""; } catch (e) { fail(e); } }
    else { d.dataset.arm = 1; d.textContent = "Click again to delete"; d.style.color = "#e6452e"; }
  };
}
function renderNotes(N, id) {
  const el = $("#notes"); if (!el) return;
  if (!N.length) { el.innerHTML = '<p class="empty">No comments yet. Be the first.</p>'; return; }
  el.innerHTML = N.map(n => `<article class="note"><p class="meta"><b>${who(n.by)}</b><span>${esc(fmt(n.at))}</span>${n.by === me ? `<button class="l" type="button" data-dn="${esc(n.id)}">Delete</button>` : ""}</p><p>${esc(n.text)}</p></article>`).join("");
  el.querySelectorAll("[data-dn]").forEach(x => x.onclick = async () => { try { await deleteDoc(doc(db, "books", id, "notes", x.dataset.dn)); } catch (e) { fail(e); } });
}
function renderLog(el, list) {
  if (!el) return; const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60 || !el.dataset.r;
  if (!list.length) { el.innerHTML = '<p class="empty">Nothing here yet.</p>'; return; }
  let last = null;
  el.innerHTML = list.map(m => { const head = m.by !== last; last = m.by;
    return `<div class="msg${m.by === me ? " mine" : ""}">${head ? `<small><b>${m.by === me ? "You" : who(m.by)}</b> · ${esc(fmt(m.at))}</small><br>` : ""}${esc(m.text)}</div>`; }).join("");
  if (atEnd) el.scrollTop = el.scrollHeight; el.dataset.r = 1;
}

/* ---------- members ---------- */
function viewMembers() {
  cur = { type: "members" }; renderIndex();
  $("#view").innerHTML = '<h1 style="margin-top:0">Members</h1><h2>The Hogs. Click a name to see their profile.</h2><ol class="mem" id="ml"></ol>';
  renderMembers();
}
function renderMembers() {
  const el = $("#ml"); if (!el) return;
  const list = [...members].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  el.innerHTML = list.map((m, i) => `<li><span class="n">${i + 1}</span><a href="#p-${esc(m.id)}" tabindex="-1" aria-hidden="true">${avatar(m, true)}</a><span class="nm"><a href="#p-${esc(m.id)}"><b>${esc(m.name || "Someone")}</b></a>${m.id === me ? " <small>(you)</small>" : ""}<br><small>${m.reading ? "Reading " + esc(m.reading) : "Joined " + esc(fmt(m.joinedAt))}</small></span>${m.id !== me ? `<button class="l" type="button" data-dm="${esc(m.id)}">Message</button>` : ""}</li>`).join("");
  el.querySelectorAll("[data-dm]").forEach(x => x.onclick = () => { openWith = x.dataset.dm; location.hash = "messages"; });
}

/* ---------- profiles ---------- */
const FIELDS = [["handle", "Chat room screen name", 24], ["reading", "Currently reading", 120], ["favBook", "Favourite book", 120], ["favAuthor", "Favourite author", 120], ["where", "Based in", 80]];
function viewProfile(uid) {
  cur = { type: "profile", uid, editing: false }; renderIndex();
  $("#view").innerHTML = '<div id="pv"><p class="empty">Loading…</p></div>';
  cur.P = () => { if (!cur.editing) renderProfile(); };
  renderProfile();
}
function renderProfile() {
  const el = $("#pv"); if (!el) return;
  const m = members.find(x => x.id === cur.uid);
  if (!m) { el.innerHTML = members.length ? '<p class="empty">This member isn’t in the club. <a href="#members">All members</a></p>' : '<p class="empty">Loading…</p>'; return; }
  const mine = m.id === me;
  const added = books.filter(b => b.addedBy === m.id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const facts = FIELDS.filter(([k]) => m[k]).map(([k, label]) => `<dt>${label}</dt><dd>${esc(m[k])}</dd>`).join("");
  el.innerHTML = `<p style="margin:0 0 18px"><a href="#members">← All members</a></p>
  <div class="prof">${avatar(m)}
   <div><h1 style="margin:0 0 4px">${esc(m.name || "Someone")}</h1><h2 style="margin:0">Member since ${esc(new Date(m.joinedAt || Date.now()).toLocaleDateString([], { month: "long", year: "numeric" }))}</h2></div></div>
  ${m.bio ? `<p class="blurb bio">${esc(m.bio)}</p>` : `<p class="empty">${mine ? "You haven’t written anything about yourself yet." : "No bio yet."}</p>`}
  ${facts ? `<dl class="facts">${facts}</dl>` : ""}
  <div class="status">${mine ? '<button class="btn" type="button" id="pe">Edit profile</button>' : `<button class="btn" type="button" id="pm">Message ${esc(m.name || "")}</button>`}</div>
  <h3 style="margin-top:36px">Books they’ve added</h3>
  ${added.length ? `<ol class="mem">${added.map(b => `<li><span class="nm"><a href="#b-${esc(b.id)}">${esc(b.title)}</a> <small>${esc(b.author)}</small></span></li>`).join("")}</ol>` : '<p class="empty">None yet.</p>'}`;
  const pm = $("#pm"); if (pm) pm.onclick = () => { openWith = m.id; location.hash = "messages"; };
  const pe = $("#pe"); if (pe) pe.onclick = () => editProfile(m);
}
function editProfile(m) {
  cur.editing = true;
  const col = mcol(m);
  $("#pv").innerHTML = `<p style="margin:0 0 18px"><a href="#members">← All members</a></p><h1 style="margin-top:0">Edit your profile</h1>
  <form class="c" id="pf" style="max-width:560px">
   <label for="pfn">Name</label><input type="text" id="pfn" maxlength="60" required>
   <label for="pfb">About you</label><textarea id="pfb" maxlength="600" placeholder="A few lines for the other Hogs"></textarea>
   ${FIELDS.map(([k, label, max]) => `<label for="pf-${k}">${label}</label><input type="text" id="pf-${k}" maxlength="${max}">`).join("")}
   <label>Profile photo</label>
   <div class="prof" style="margin:6px 0 0"><span id="pfav"></span>
    <div class="status" style="margin:0"><label class="btn ghost" for="pfp" style="display:inline-flex;align-items:center;margin:0;color:var(--ink);cursor:pointer">Choose photo</label><input type="file" id="pfp" accept="image/*" style="position:absolute;opacity:0;width:1px;height:1px">
    <button class="l" type="button" id="pfr">Remove photo</button></div></div>
   <label>Badge colour (shown when there’s no photo)</label>
   <div class="sw" role="radiogroup" aria-label="Badge colour">${COLORS.map((c, i) => `<label><input type="radio" name="pfc" value="${c}" ${c === col ? "checked" : ""} aria-label="Colour ${i + 1}"><span style="background:${c}"></span></label>`).join("")}</div>
   <div class="status" style="margin-top:20px"><button class="btn" type="submit">Save profile</button><button class="l" type="button" id="pfx">Cancel</button></div>
  </form>`;
  $("#pfn").value = m.name || ""; $("#pfb").value = m.bio || "";
  let photo = okPhoto(m.photo) ? m.photo : "";
  const showAv = () => { $("#pfav").innerHTML = avatar({ ...m, photo, name: $("#pfn").value || m.name }); $("#pfr").hidden = !photo; };
  showAv();
  $("#pfp").onchange = async () => {
    const f = $("#pfp").files[0]; if (!f) return;
    try { photo = await squarePhoto(f); showAv(); } catch (e) { toast("That file couldn’t be read as a photo. Try a JPEG or PNG."); }
    $("#pfp").value = "";
  };
  $("#pfr").onclick = () => { photo = ""; showAv(); };
  FIELDS.forEach(([k]) => $("#pf-" + k).value = m[k] || "");
  $("#pfx").onclick = () => { cur.editing = false; renderProfile(); };
  $("#pf").onsubmit = async e => {
    e.preventDefault();
    const name = $("#pfn").value.trim(); if (!name) return;
    const data = { name, bio: $("#pfb").value.trim(), photo, color: (document.querySelector('input[name="pfc"]:checked') || {}).value || col };
    FIELDS.forEach(([k]) => data[k] = $("#pf-" + k).value.trim());
    try { await updateDoc(doc(db, "members", me), data); myName = name; cur.editing = false; renderProfile(); toast("Profile saved."); }
    catch (err) { fail(err); }
  };
}

/* ---------- chat room ---------- */
const INK = ["#000000", "#1a3cc8", "#c0141c", "#0a7a2a", "#7a1fa2", "#8a4b08", "#0b7c86", "#d0187a"];
const HERE_MS = 120000;
let presence = [];
let chatStyle = { b: false, i: false, u: false, c: "#000000" };
try { Object.assign(chatStyle, JSON.parse(localStorage.getItem("bc-chatstyle") || "{}")); } catch (e) {}
let chatSound = false; try { chatSound = localStorage.getItem("bc-chatsound") === "1"; } catch (e) {}
const sn = id => { const m = members.find(x => x.id === id); return (m && (m.handle || m.name)) || "Someone"; };
const hereNow = () => presence.filter(p => (p.at || 0) > Date.now() - HERE_MS);
function navChat() { const n = hereNow().length; const a = $("#navc"); if (a) a.innerHTML = "Chat room" + (n ? ` <span class="here">${n}</span>` : ""); }
let actx = null;
function ding(up) {
  if (!chatSound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.type = "triangle"; o.frequency.setValueAtTime(up ? 660 : 880, t); o.frequency.setValueAtTime(up ? 990 : 660, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.32);
  } catch (e) {}
}
function viewChat() {
  cur = { type: "chat" }; renderIndex();
  $("#view").innerHTML = `<div class="aol">
   <div class="aol-t"><span class="aol-logo" aria-hidden="true">▲</span><span>Hogs Online — [The Reading Room]</span><span class="aol-w" aria-hidden="true"><i>_</i><i>□</i><i>×</i></span></div>
   <div class="aol-b">
    <div class="aol-log" id="rl" role="log" aria-live="polite"><p class="sys">Connecting…</p></div>
    <div class="aol-ppl"><p class="aol-n"><b id="pc">0</b> people here</p><ul id="pl"></ul><p class="aol-hint">Click a name for their profile</p></div>
   </div>
   <form class="aol-f" id="rf" autocomplete="off">
    <div class="aol-tools" role="toolbar" aria-label="Text style">
     <button type="button" class="tk" data-k="b" aria-label="Bold"><b>B</b></button>
     <button type="button" class="tk" data-k="i" aria-label="Italic"><i>I</i></button>
     <button type="button" class="tk" data-k="u" aria-label="Underline"><u>U</u></button>
     <span class="inks">${INK.map(c => `<button type="button" class="ink" data-c="${c}" style="background:${c}" aria-label="Text colour ${c}"></button>`).join("")}</span>
     <button type="button" class="tk snd" id="snd" aria-label="Sounds">♪</button>
    </div>
    <div class="aol-in"><input type="text" id="rt" maxlength="500" placeholder="Say something to the room" aria-label="Chat message"><button class="aol-send" type="submit">Send</button></div>
   </form>
  </div>`;
  const tools = () => {
    $("#rf").querySelectorAll(".tk[data-k]").forEach(b => b.setAttribute("aria-pressed", !!chatStyle[b.dataset.k]));
    $("#rf").querySelectorAll(".ink").forEach(b => b.setAttribute("aria-pressed", b.dataset.c === chatStyle.c));
    $("#snd").setAttribute("aria-pressed", chatSound);
    const i = $("#rt"); i.style.fontWeight = chatStyle.b ? 700 : 400; i.style.fontStyle = chatStyle.i ? "italic" : "normal"; i.style.textDecoration = chatStyle.u ? "underline" : "none"; i.style.color = chatStyle.c;
    try { localStorage.setItem("bc-chatstyle", JSON.stringify(chatStyle)); localStorage.setItem("bc-chatsound", chatSound ? "1" : "0"); } catch (e) {}
  };
  $("#rf").querySelectorAll(".tk[data-k]").forEach(b => b.onclick = () => { chatStyle[b.dataset.k] = !chatStyle[b.dataset.k]; tools(); $("#rt").focus(); });
  $("#rf").querySelectorAll(".ink").forEach(b => b.onclick = () => { chatStyle.c = b.dataset.c; tools(); $("#rt").focus(); });
  $("#snd").onclick = () => { chatSound = !chatSound; tools(); ding(true); };
  tools();

  let R = [], firstLoad = true, was = 0, alive = true;
  subs.push(onSnapshot(query(collection(db, "room"), orderBy("at", "desc"), limit(150)), s => {
    const fresh = !firstLoad && s.docChanges().some(c => c.type === "added" && c.doc.data().by !== me);
    R = snapList(s).reverse(); renderRoom(R);
    if (firstLoad && !s.metadata.fromCache) { firstLoad = false; announce(R); }
    if (fresh) ding(R.length && R[R.length - 1].type === "enter");
  }, fail));
  cur.C = () => renderRoom(R);
  cur.P = renderPeople;
  renderPeople();

  // presence: say hello, keep a heartbeat, say goodbye
  const pref = doc(db, "presence", me);
  const ready = (async () => {
    try { const prev = await getDoc(pref); was = prev.exists() ? prev.data().at || 0 : 0; await setDoc(pref, { at: Date.now() }); }
    catch (e) { fail(e); }
  })();
  // post "has entered" unless we're already in (e.g. bounced away and back within a couple of minutes)
  async function announce(list) {
    await ready; if (!alive) return;
    const last = [...list].reverse().find(m => m.by === me && m.type !== "msg");
    if (!last || last.type === "leave" || Date.now() - was > HERE_MS)
      addDoc(collection(db, "room"), { by: me, type: "enter", at: Date.now() }).catch(() => {});
  }
  const beat = setInterval(() => { setDoc(pref, { at: Date.now() }).catch(() => {}); }, 45000);
  const tick = setInterval(renderPeople, 20000);
  const bye = () => { deleteDoc(pref).catch(() => {}); };
  window.addEventListener("pagehide", bye);
  cur.cleanup = () => {
    alive = false; clearInterval(beat); clearInterval(tick); window.removeEventListener("pagehide", bye);
    deleteDoc(pref).then(() => addDoc(collection(db, "room"), { by: me, type: "leave", at: Date.now() })).catch(() => {});
  };

  $("#rf").onsubmit = async e => {
    e.preventDefault(); const i = $("#rt"), text = i.value.trim(); if (!text) return; i.value = "";
    try { await addDoc(collection(db, "room"), { by: me, type: "msg", text, at: Date.now(), b: !!chatStyle.b, i: !!chatStyle.i, u: !!chatStyle.u, c: chatStyle.c }); }
    catch (err) { i.value = text; fail(err); }
    i.focus();
  };
  $("#rt").focus({ preventScroll: true });
}
function renderRoom(R) {
  const el = $("#rl"); if (!el) return;
  const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60 || !el.dataset.r;
  el.innerHTML = R.length ? R.map(m => {
    const t = esc(new Date(m.at || 0).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    if (m.type === "enter" || m.type === "leave")
      return `<p class="sys" title="${t}"><b class="sn host">OnlineHost:</b> <a href="#p-${esc(m.by)}">${esc(sn(m.by))}</a> has ${m.type === "enter" ? "entered" : "left"} the room.</p>`;
    const col = INK.includes(m.c) ? m.c : "#000000";
    const st = `color:${col};${m.b ? "font-weight:700;" : ""}${m.i ? "font-style:italic;" : ""}${m.u ? "text-decoration:underline;" : ""}`;
    return `<p title="${t}"><a class="sn${m.by === me ? " me" : ""}" href="#p-${esc(m.by)}">${esc(sn(m.by))}:</a> <span class="tx" style="${st}">${esc(m.text)}</span></p>`;
  }).join("") : '<p class="sys"><b class="sn host">OnlineHost:</b> Welcome to The Reading Room. It’s quiet in here — say hi.</p>';
  if (atEnd) el.scrollTop = el.scrollHeight; el.dataset.r = 1;
}
function renderPeople() {
  navChat();
  const ul = $("#pl"); if (!ul) return;
  const list = hereNow().map(p => p.id).sort((a, b) => sn(a).localeCompare(sn(b)));
  $("#pc").textContent = list.length;
  ul.innerHTML = list.map(id => `<li><a href="#p-${esc(id)}">${esc(sn(id))}</a>${id === me ? " <small>(you)</small>" : ""}</li>`).join("");
}

/* ---------- messages ---------- */
const pairOf = o => [me, o].sort().join("_");
const other = c => (c.people || []).find(p => p !== me) || me;
const unread = c => c.lastBy && c.lastBy !== me && (c.lastAt || 0) > (seen[c.id] || 0);
function navCount() { const n = convos.filter(unread).length; $("#navm").innerHTML = "Messages" + (n ? `<span class="dot" aria-label="${n} unread"></span>` : ""); }
function viewMessages() {
  cur = { type: "messages" }; renderIndex();
  $("#view").innerHTML = `<h1 style="margin-top:0">Messages</h1><h2>Private between the two of you.</h2>
  <div class="dm"><div><div class="cl" id="cl"></div>
   <form class="c" id="nfm"><label for="ns">New message to</label><select id="ns"></select><div><button class="btn" type="submit">Start</button></div></form></div>
   <div><div id="th"></div></div></div>`;
  $("#nfm").onsubmit = e => { e.preventDefault(); const v = $("#ns").value; if (v) openConvo(v); };
  renderConvos();
  if (openWith) { const o = openWith; openWith = null; openConvo(o); }
  else { const first = [...convos].sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))[0];
    if (first && window.innerWidth > 820) openConvo(other(first)); else renderThreadShell(); }
}
function renderConvos() {
  const el = $("#cl"); if (!el) return;
  const list = [...convos].sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  el.innerHTML = list.length ? list.map(c => `<a href="#messages" data-o="${esc(other(c))}" class="${c.id === openPair ? "on" : ""}">${esc(nm(other(c)))}${unread(c) ? '<span class="dot"></span>' : ""}<small>${c.lastBy === me ? "You: " : ""}${esc(c.last || "")} · ${esc(fmt(c.lastAt))}</small></a>`).join("") : '<p class="empty">No conversations yet.</p>';
  el.querySelectorAll("[data-o]").forEach(a => a.onclick = e => { e.preventDefault(); openConvo(a.dataset.o); });
  const s = $("#ns");
  if (s && document.activeElement !== s) { const opts = members.filter(m => m.id !== me);
    s.innerHTML = opts.length ? opts.map(m => `<option value="${esc(m.id)}">${esc(m.name || "Someone")}</option>`).join("") : '<option value="">No other members yet</option>'; }
}
function renderThreadShell(o) {
  const th = $("#th"); if (!th) return;
  if (!o) { th.innerHTML = '<p class="empty">Pick a conversation, or start a new one.</p>'; return; }
  th.innerHTML = `<h3 id="tn"></h3><div class="log" id="tl"><p class="empty">Loading…</p></div>
  <form class="c row" id="tf"><input type="text" id="tt" maxlength="2000" aria-label="Your message" placeholder="Write a message"><button class="btn" type="submit">Send</button></form>`;
  $("#tn").textContent = nm(o);
}
function openConvo(o) {
  if (tsub) { tsub(); tsub = null; }
  const pair = pairOf(o); openPair = pair; renderThreadShell(o); renderConvos();
  let M = [];
  tsub = onSnapshot(query(collection(db, "convos", pair, "msgs"), orderBy("at", "asc"), limit(500)), s => {
    M = snapList(s); renderLog($("#tl"), M); seen[pair] = Date.now(); saveSeen(); navCount(); renderConvos();
  }, fail);
  cur.T = () => { renderLog($("#tl"), M); const n = $("#tn"); if (n) n.textContent = nm(o); };
  $("#tf").onsubmit = async e => {
    e.preventDefault(); const i = $("#tt"), text = i.value.trim(); if (!text) return; i.value = ""; const at = Date.now();
    try {
      await addDoc(collection(db, "convos", pair, "msgs"), { by: me, to: o, text, at });
      await setDoc(doc(db, "convos", pair), { people: [me, o].sort(), last: text.slice(0, 140), lastAt: at, lastBy: me });
    } catch (err) { i.value = text; fail(err); }
  };
  if (window.innerWidth <= 820) $("#th").scrollIntoView({ block: "start" });
}

/* ---------- add book ---------- */
const ov = $("#ov");
function openAdd() { $("#by").value = YEAR; ov.hidden = false; $("#bt").focus(); }
document.addEventListener("click", e => { if (e.target.closest("[data-add]")) openAdd(); });
$("#addb").onclick = openAdd; $("#ovx").onclick = () => ov.hidden = true;
document.addEventListener("keydown", e => { if (e.key === "Escape" && !ov.hidden) ov.hidden = true; });
$("#bf").onsubmit = async e => {
  e.preventDefault();
  const title = $("#bt").value.trim(), author = $("#ba").value.trim(); if (!title || !author) return;
  const pub = parseInt($("#bp").value, 10), ry = parseInt($("#by").value, 10);
  try {
    const ref = await addDoc(collection(db, "books"), { title, author, published: isNaN(pub) ? null : pub, readIn: isNaN(ry) ? YEAR : ry,
      status: $("#bs").value, blurb: $("#bb").value.trim(), addedBy: me, createdAt: Date.now(), color: COLORS[Math.floor(Math.random() * COLORS.length)] });
    $("#bf").reset(); ov.hidden = true; location.hash = "b-" + ref.id;
  } catch (err) { fail(err); }
};

function refresh() { renderIndex(); renderBookHead(); cur.N && cur.N(); cur.C && cur.C(); cur.T && cur.T(); cur.P && cur.P(); renderMembers(); renderConvos(); }

/* ---------- start ---------- */
function startApp() {
  show("app");
  globalSubs.push(onSnapshot(query(collection(db, "books"), orderBy("createdAt", "asc")), s => {
    books = snapList(s); const first = !booksLoaded; booksLoaded = true; renderIndex();
    if ((first && (cur.type === "home" || cur.type === "book")) || (cur.type === "home" && !books.some(b => b.id === cur.id)) || (cur.type === "book" && !$("#bh"))) route(); else { renderBookHead(); cur.P && cur.P(); }
  }, fail));
  globalSubs.push(onSnapshot(collection(db, "members"), s => { members = snapList(s); refresh(); }, fail));
  globalSubs.push(onSnapshot(collection(db, "presence"), s => { presence = snapList(s); renderPeople(); }, () => {}));
  globalSubs.push(onSnapshot(query(collection(db, "convos"), where("people", "array-contains", me)), s => { convos = snapList(s); navCount(); renderConvos(); }, fail));
  route();
}
window.addEventListener("hashchange", route);
