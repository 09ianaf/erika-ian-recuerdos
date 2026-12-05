import { supabase } from "./supabase.js";

const $ = (id) => document.getElementById(id);
let mode = "login";
let currentUser = null;
let isAdmin = false;
let visitorPreview = false;
let profileActive = false;
let memories = [];

function message(id, text) { $(id).textContent = text || ""; }
function setMode(next) {
  mode = next;
  window.authMode = next;
  $("show-login").classList.toggle("active", mode === "login");
  $("show-signup").classList.toggle("active", mode === "signup");
  $("auth-submit").textContent = mode === "login" ? "Entrar a nuestros recuerdos" : "Crear mi cuenta";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  message("auth-message", "");
}
$("show-login").addEventListener("click", () => setMode("login"));
$("show-signup").addEventListener("click", () => setMode("signup"));

$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("email").value.trim();
  const password = $("password").value;
  $("auth-submit").disabled = true;
  message("auth-message", "Un momento...");
  try {
    if ((window.authMode || mode) === "signup") {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      message("auth-message", "Cuenta creada. Ya puedes entrar a nuestros recuerdos.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) {
    message("auth-message", error.message || "No se pudo completar la operación.");
  } finally { $("auth-submit").disabled = false; }
});

$("logout").addEventListener("click", async () => { await supabase.auth.signOut(); });

$("preview-toggle").addEventListener("click", () => {
  if (!isAdmin) return;
  visitorPreview = !visitorPreview;
  $("admin-panel").classList.toggle("hidden", visitorPreview);
  $("preview-banner").classList.toggle("hidden", !visitorPreview);
  $("preview-toggle").textContent = visitorPreview ? "Volver al modo administrador" : "Ver como visitante";
  window.scrollTo({ top: 0, behavior: "smooth" });
});

function updateCounter() {
  const start = new Date(2023, 10, 2);
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();
  if (days < 0) {
    months--;
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  }
  if (months < 0) { years--; months += 12; }
  $("years").textContent = years;
  $("months").textContent = months;
  $("days").textContent = days;
}

async function loadProfile(user) {
  const { data, error } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No se ha encontrado tu perfil. Contacta con Ian.");
  profileActive = data.active === true;
  isAdmin = data.role === "admin";
  if (!profileActive) throw new Error("Tu cuenta todavía no está habilitada. Contacta con el administrador.");
}

async function loadMemories() {
  const { data, error } = await supabase.from("memories").select("*").order("memory_date", {ascending:false});
  if (error) throw error;
  memories = data || [];
  renderMemories();
}
async function renderMemories() {
  const photos = memories.filter(m => m.kind === "photo" || m.kind === "video");
  $("gallery").innerHTML = "";
  if (!photos.length) $("gallery").innerHTML = '<p class="empty-state">Todavía no hay recuerdos. Pronto llenaremos este espacio. ♡</p>';
  for (const m of photos) {
    const card = document.createElement("article");
    card.className = "memory-card";
    let image = '<div class="map-placeholder">♡</div>';
    if (m.image_url) {
      const { data: signed } = await supabase.storage.from("memory-photos").createSignedUrl(m.image_url, 3600);
      if (signed?.signedUrl) image = '<img loading="lazy" src="' + escapeAttr(signed.signedUrl) + '" alt="">';
    }
    const link = m.kind === "video" && m.video_url ? '<p><a target="_blank" rel="noopener" href="' + escapeAttr(m.video_url) + '">Ver vídeo ↗</a></p>' : "";
    card.innerHTML = image + '<h3>' + escapeHtml(m.title) + '</h3><p class="memory-date">' + formatDate(m.memory_date) + '</p><p>' + escapeHtml(m.description || "") + '</p>' + link;
    $("gallery").appendChild(card);
  }
  const diary = memories.filter(m => m.kind === "diary");
  $("diary-list").innerHTML = "";
  if (!diary.length) $("diary-list").innerHTML = '<p class="empty-state">Nuestro diario está esperando su primera página.</p>';
  diary.forEach(m => {
    const entry = document.createElement("article");
    entry.className = "diary-entry";
    entry.innerHTML = '<time>' + formatDate(m.memory_date) + '</time><div><h3>' + escapeHtml(m.title) + '</h3><p>' + escapeHtml(m.description || "") + '</p></div>';
    $("diary-list").appendChild(entry);
  });
  const places = memories.filter(m => m.kind === "place");
  $("map-placeholder").innerHTML = places.length ? "♡<p>" + places.map(m => escapeHtml(m.title) + " · " + formatDate(m.memory_date)).join("<br>") + "</p>" : '♡<p>El mapa de nuestros viajes aparecerá aquí cuando añadamos nuestro primer lugar.</p>';
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function escapeAttr(value) { return escapeHtml(value); }
function formatDate(value) { if (!value) return ""; return new Date(value + "T12:00:00").toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"}); }

$("memory-type").addEventListener("change", () => {
  $("extra-fields").classList.toggle("hidden", !["video","place"].includes($("memory-type").value));
});
$("memory-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isAdmin || visitorPreview) return;
  const btn = event.submitter;
  btn.disabled = true;
  message("admin-message", "Guardando recuerdo...");
  try {
    let imageUrl = null;
    const file = $("memory-file").files[0];
    if (file) {
      if (!file.type.startsWith("image/")) throw new Error("Selecciona un archivo de imagen.");
      const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"") || "jpg";
      const path = currentUser.id + "/" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await supabase.storage.from("memory-photos").upload(path, file, {upsert:false});
      if (uploadError) throw uploadError;
      imageUrl = path;
    }
    const kind = $("memory-type").value;
    const payload = {
      title: $("memory-title").value.trim(),
      description: $("memory-description").value.trim(),
      memory_date: $("memory-date").value,
      kind,
      image_url: imageUrl,
      video_url: kind === "video" ? $("memory-url").value.trim() || null : null,
      location_text: kind === "place" ? $("memory-location").value.trim() || null : null,
      created_by: currentUser.id
    };
    const { error } = await supabase.from("memories").insert(payload);
    if (error) throw error;
    $("memory-form").reset();
    $("extra-fields").classList.add("hidden");
    message("admin-message", "Recuerdo guardado. ♡");
    await loadMemories();
  } catch (error) { message("admin-message", error.message || "No se pudo guardar."); }
  finally { btn.disabled = false; }
});

async function showApp(user) {
  currentUser = user;
  try {
    await loadProfile(user);
    $("auth-screen").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("admin-panel").classList.toggle("hidden", !isAdmin || visitorPreview);
    $("preview-toggle").classList.toggle("hidden", !isAdmin);
    $("preview-toggle").textContent = "Ver como visitante";
    updateCounter();
    await loadMemories();
  } catch (error) {
    await supabase.auth.signOut();
    $("app").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
    message("auth-message", error.message);
  }
}
supabase.auth.onAuthStateChange((_event, session) => {
  if (session?.user) showApp(session.user);
  else {
    currentUser = null; isAdmin = false; visitorPreview = false;
    $("app").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
  }
});
const { data: { session } } = await supabase.auth.getSession();
if (session?.user) await showApp(session.user);
updateCounter();
