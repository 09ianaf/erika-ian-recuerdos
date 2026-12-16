import { supabase } from "./supabase.js";

const $ = (id) => document.getElementById(id);
let mode = "login";
let currentUser = null;
let isAdmin = false;
let visitorPreview = true;
let memories = [];
let map = null;
let mapMarkers = null;
let mapPickMode = false;
let selectedLatLng = null;

function message(id, text) { const el = $(id); if (el) el.textContent = text || ""; }
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function escapeAttr(value) { return escapeHtml(value); }
function formatDate(value) { if (!value) return ""; return new Date(value + "T12:00:00").toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"}); }

function setMode(next) {
  mode = next;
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
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;
      if (data.session) message("auth-message", "Cuenta creada. Entrando...");
      else message("auth-message", "Cuenta creada. Si Supabase sigue pidiendo confirmar el correo, hay que desactivar esa opción en Auth.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) { message("auth-message", error.message || "No se pudo completar la operación."); }
  finally { $("auth-submit").disabled = false; }
});

function closeMenu() {
  $("side-menu").classList.remove("open");
  $("menu-backdrop").classList.add("hidden");
  $("menu-toggle").setAttribute("aria-expanded","false");
  $("side-menu").setAttribute("aria-hidden","true");
}
function openMenu() {
  $("side-menu").classList.add("open");
  $("menu-backdrop").classList.remove("hidden");
  $("menu-toggle").setAttribute("aria-expanded","true");
  $("side-menu").setAttribute("aria-hidden","false");
}
$("menu-toggle").addEventListener("click", () => $("side-menu").classList.contains("open") ? closeMenu() : openMenu());
$("menu-close").addEventListener("click", closeMenu);
$("menu-backdrop").addEventListener("click", closeMenu);

function showScreen(name) {
  const target = $("screen-" + name);
  if (!target) return;
  document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
  target.classList.remove("hidden");
  document.querySelectorAll(".menu-link[data-screen]").forEach(b => b.classList.toggle("active", b.dataset.screen === name));
  closeMenu();
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  window.scrollTo({top:0,behavior:"instant"});
  if (name === "map") {
    ensureMap();
    setTimeout(() => map?.invalidateSize(), 120);
  }
  window.dispatchEvent(new CustomEvent("app:screen-change", { detail: { name } }));
  if (name === "widgets") { const count = $("widget-days-count"); if (count) count.textContent = totalRelationshipDays().toLocaleString("es-ES"); }
}
document.querySelectorAll("[data-screen]").forEach(el => el.addEventListener("click", () => showScreen(el.dataset.screen)));

const helpSearch = $("help-search");
if (helpSearch) {
  const filterHelp = () => {
    const term = helpSearch.value.trim().toLocaleLowerCase("es");
    const cards = [...document.querySelectorAll(".help-guide-card")];
    const faqs = [...document.querySelectorAll(".help-faq-item")];
    let visible = 0;
    cards.forEach(card => {
      const match = !term || card.textContent.toLocaleLowerCase("es").includes(term);
      card.hidden = !match;
      if (match) visible++;
    });
    faqs.forEach(item => {
      const match = !term || item.textContent.toLocaleLowerCase("es").includes(term);
      item.hidden = !match;
      if (match) visible++;
    });
    $("help-search-empty")?.classList.toggle("hidden", !term || visible > 0);
  };
  helpSearch.addEventListener("input", filterHelp);
}


$("logout").addEventListener("click", async () => { closeMenu(); await supabase.auth.signOut(); });

function totalRelationshipDays() {
  const start = new Date(2023, 10, 2);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((today - start) / 86400000));
}

async function loadCoupleWidgets() {
  const count = $("widget-days-count");
  if (count) count.textContent = totalRelationshipDays().toLocaleString("es-ES");
  const select = $("widget-photo-select");
  if (!select) return;
  const photos = memories.filter(m => m.kind === "photo" && m.image_url);
  select.innerHTML = `<option value="">Selecciona una fotografía...</option>` + photos.map(m => `<option value="${escapeAttr(m.id)}">${escapeHtml(m.title || "Fotografía")} · ${escapeHtml(formatDate(m.memory_date))}</option>`).join("");
  const { data, error } = await supabase.from("couple_widget_settings").select("photo_memory_id").eq("id", 1).maybeSingle();
  if (error) { message("widget-message", "No se pudo cargar la configuración. Ejecutad el nuevo SQL de widgets en Supabase."); return; }
  if (data?.photo_memory_id && photos.some(m => String(m.id) === String(data.photo_memory_id))) {
    select.value = data.photo_memory_id;
    await renderWidgetPhoto(data.photo_memory_id);
  } else { await renderWidgetPhoto(null); }
}

async function renderWidgetPhoto(memoryId) {
  const frame = $("widget-photo-frame");
  const caption = $("widget-photo-caption");
  if (!frame) return;
  const memory = memories.find(m => String(m.id) === String(memoryId));
  if (!memory?.image_url) { frame.innerHTML = `<div class="widget-photo-empty">Vuestra foto favorita aparecerá aquí ♡</div>`; caption.textContent = "Un recuerdo nuestro"; return; }
  const { data, error } = await supabase.storage.from("memory-photos").createSignedUrl(memory.image_url, 3600);
  if (error || !data?.signedUrl) { frame.innerHTML = `<div class="widget-photo-empty">No se ha podido cargar esta foto.</div>`; return; }
  frame.innerHTML = `<img src="${escapeAttr(data.signedUrl)}" alt="${escapeAttr(memory.title || "Recuerdo de Erika e Ian")}">`;
  caption.textContent = memory.title || "Un recuerdo nuestro ♡";
}

$("widget-photo-save")?.addEventListener("click", async () => {
  const button = $("widget-photo-save"); button.disabled = true; message("widget-message", "Guardando...");
  try {
    const photoId = $("widget-photo-select").value || null;
    const { error } = await supabase.from("couple_widget_settings").upsert({ id: 1, photo_memory_id: photoId, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw error;
    await renderWidgetPhoto(photoId); message("widget-message", "Fotografía actualizada para los dos. ♡");
  } catch (error) { message("widget-message", error.message || "No se pudo guardar la fotografía."); }
  finally { button.disabled = false; }
});
$("widget-photo-clear")?.addEventListener("click", async () => {
  $("widget-photo-select").value = ""; $("widget-photo-save").click();
});

supabase.channel("couple-widgets-live")
  .on("postgres_changes", { event: "*", schema: "public", table: "couple_widget_settings" }, async payload => {
    const photoId = payload.new?.photo_memory_id ?? null;
    const select = $("widget-photo-select");
    if (select) select.value = photoId ? String(photoId) : "";
    await renderWidgetPhoto(photoId);
  })
  .subscribe();

function updateCounter() {
  const start = new Date(2023, 10, 2);
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();
  if (days < 0) { months--; days += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
  if (months < 0) { years--; months += 12; }
  $("years").textContent = years;
  $("months").textContent = months;
  $("days").textContent = days;
}

async function loadProfile(user) {
  const { data, error } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No se ha encontrado tu perfil. Contacta con Ian.");
  if (data.active !== true) throw new Error("Tu cuenta todavía no está habilitada.");
  isAdmin = data.role === "admin";
  updateAdminControls();
}
function updateAdminControls() {
  const adminActive = isAdmin && !visitorPreview;
  $("mode-indicator").classList.toggle("hidden", !adminActive);
  $("admin-menu-action").classList.toggle("hidden", adminActive);
  $("visitor-menu-action").classList.toggle("hidden", !adminActive);
  if (!adminActive && $("screen-admin") && !$("screen-admin").classList.contains("hidden")) showScreen("home");
  window.dispatchEvent(new CustomEvent("app:admin-mode",{detail:{active:adminActive}}));
}
$("admin-menu-action").addEventListener("click", () => {
  closeMenu();
  if (isAdmin) { visitorPreview = false; $("preview-banner").classList.add("hidden"); updateAdminControls(); showScreen("admin"); return; }
  $("admin-unlock-modal").classList.remove("hidden");
  $("admin-password").value = "";
  message("unlock-message","");
  $("admin-password").focus();
});
$("close-unlock").addEventListener("click", () => $("admin-unlock-modal").classList.add("hidden"));
$("admin-unlock-modal").addEventListener("click", e => { if (e.target === $("admin-unlock-modal")) $("admin-unlock-modal").classList.add("hidden"); });
$("visitor-menu-action").addEventListener("click", () => {
  visitorPreview = true;
  updateAdminControls();
  showScreen("home");
  $("preview-banner").classList.remove("hidden");
});
$("admin-unlock-form").addEventListener("submit", async e => {
  e.preventDefault();
  const button = $("unlock-submit");
  button.disabled = true;
  message("unlock-message","Comprobando contraseña...");
  try {
    const { data, error } = await supabase.rpc("unlock_admin_mode", {
      p_password: $("admin-password").value
    });
    if (error) throw error;
    if (data !== true) throw new Error("No se ha podido activar el modo administrador.");
    $("admin-unlock-modal").classList.add("hidden");
    visitorPreview = false;
    $("preview-banner").classList.add("hidden");
    await loadProfile(currentUser);
    updateAdminControls();
    showScreen("admin");
  } catch (error) {
    message("unlock-message", error.message || "No se ha podido comprobar la contraseña.");
  } finally { button.disabled = false; }
});

$("memory-type").addEventListener("change", updateExtraFields);
function updateExtraFields() {
  const kind = $("memory-type").value;
  $("extra-fields").classList.toggle("hidden", !["video","place"].includes(kind));
  $("video-field").classList.toggle("hidden", kind !== "video");
  $("place-fields").classList.toggle("hidden", kind !== "place");
  $("memory-folder-field")?.classList.toggle("hidden", kind !== "photo");
}
$("cancel-edit").addEventListener("click", resetMemoryForm);
$("pick-location").addEventListener("click", () => { if (!isAdmin || visitorPreview) return; if ($("memory-type").value !== "place") $("memory-type").value = "place"; updateExtraFields(); mapPickMode = true; message("map-hint","Modo selección: pulsa en el mapa para colocar la marca."); showScreen("map"); message("map-hint","Modo selección: pulsa en el mapa para colocar la marca."); });
function resetMemoryForm() {
  $("memory-form").reset();
  $("memory-id").value = "";
  $("memory-form-title").textContent = "Añadir un recuerdo";
  $("save-memory").textContent = "Guardar recuerdo ♡";
  $("cancel-edit").classList.add("hidden");
  $("extra-fields").classList.add("hidden");
  selectedLatLng = null;
  message("admin-message","");
}

function getCoordinates(memory) {
  if (Number.isFinite(Number(memory.latitude)) && Number.isFinite(Number(memory.longitude)) && memory.latitude !== null && memory.longitude !== null) {
    return [Number(memory.latitude), Number(memory.longitude)];
  }
  const match = String(memory.location_text || "").match(/(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)/);
  return match ? [Number(match[1]), Number(match[2])] : null;
}
function ensureMap() {
  if (map || !window.L) return;
  map = L.map("map").setView([25,0],2);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);
  mapMarkers = L.layerGroup().addTo(map);
  map.on("click", event => {
    if (!mapPickMode || !isAdmin || visitorPreview) return;
    selectedLatLng = event.latlng;
    $("memory-lat").value = event.latlng.lat.toFixed(6);
    $("memory-lng").value = event.latlng.lng.toFixed(6);
    $("selected-coordinates").textContent = "Punto elegido: " + event.latlng.lat.toFixed(5) + ", " + event.latlng.lng.toFixed(5);
    mapPickMode = false;
    message("admin-message","Ubicación seleccionada. Completa el recuerdo y guárdalo.");
    showScreen("admin");
  });
  renderMapMarkers();
  window.dispatchEvent(new CustomEvent("app:map-ready", { detail: { map } }));
}
function renderMapMarkers() {
  if (!mapMarkers) return;
  mapMarkers.clearLayers();
  memories.filter(m => m.kind === "place").forEach(m => {
    const coords = getCoordinates(m);
    if (!coords || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return;
    const marker = L.marker(coords).addTo(mapMarkers);
    const location = m.location_text && !/^-?\d/.test(m.location_text) ? '<p>'+escapeHtml(m.location_text)+'</p>' : "";
    marker.bindPopup("<strong>"+escapeHtml(m.title)+"</strong><p>"+escapeHtml(formatDate(m.memory_date))+"</p>"+location+"<p>"+escapeHtml(m.description || "")+"</p>");
  });
}
$("screen-map").addEventListener("click", e => {
  if (e.target.closest(".map-pick-trigger")) return;
});

async function loadMemories() {
  const { data, error } = await supabase.from("memories").select("*").order("memory_date",{ascending:false});
  if (error) throw error;
  memories = data || [];
  await renderMemories();
}
async function renderMemories() {
  const gallery = $("gallery");
  gallery.innerHTML = "";
  // Los archivos que pertenecen a una carpeta solo se muestran dentro de ella.
  const items = memories.filter(m => !m.folder_id && (m.kind === "photo" || m.kind === "video"));
  if (!items.length) gallery.innerHTML = '<p class="empty-state">Todavía no hay recuerdos. Pronto llenaremos este espacio. ♡</p>';
  for (const m of items) {
    const card = document.createElement("article");
    card.className = "memory-card";
    let image = '<div class="memory-no-image">♡</div>';
    if (m.image_url) {
      const { data: signed } = await supabase.storage.from("memory-photos").createSignedUrl(m.image_url,3600);
      if (signed?.signedUrl) image = m.kind === "video" ? '<video controls preload="metadata" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:9px" src="'+escapeAttr(signed.signedUrl)+'"></video>' : '<img loading="lazy" src="'+escapeAttr(signed.signedUrl)+'" alt="'+escapeAttr(m.title)+'">';
    }
    const link = m.kind === "video" && m.video_url ? '<p><a target="_blank" rel="noopener" href="'+escapeAttr(m.video_url)+'">Ver vídeo ↗</a></p>' : "";
    card.innerHTML = image+'<h3>'+escapeHtml(m.title)+'</h3><p class="memory-date">'+formatDate(m.memory_date)+'</p><p>'+escapeHtml(m.description || "")+'</p>'+link;
    gallery.appendChild(card);
  }
  const diary = memories.filter(m => m.kind === "diary");
  $("diary-list").innerHTML = "";
  if (!diary.length) $("diary-list").innerHTML = '<p class="empty-state">Nuestro diario está esperando su primera página.</p>';
  diary.forEach(m => {
    const entry = document.createElement("article");
    entry.className = "diary-entry";
    entry.innerHTML = '<time>'+formatDate(m.memory_date)+'</time><div><h3>'+escapeHtml(m.title)+'</h3><p>'+escapeHtml(m.description || "")+'</p></div>';
    $("diary-list").appendChild(entry);
  });
  renderMapMarkers();
  renderAdminMemoryList();
}
function renderAdminMemoryList() {
  const wrap = $("admin-memory-list");
  if (!wrap) return;
  wrap.innerHTML = "";
  if (!memories.length) { wrap.innerHTML = '<p class="empty-state">Todavía no hay recuerdos guardados.</p>'; return; }
  // Los recuerdos guardados en carpetas se administran desde su propia carpeta.
  memories.filter(m => !m.folder_id).forEach(m => {
    const row = document.createElement("article");
    row.className = "admin-memory-row";
    row.innerHTML = '<div><strong>'+escapeHtml(m.title)+'</strong><span>'+escapeHtml(m.kind)+' · '+formatDate(m.memory_date)+'</span></div><div class="admin-row-actions"><button type="button" class="secondary-btn edit-memory">Editar</button><button type="button" class="danger-btn delete-memory">Borrar</button></div>';
    row.querySelector(".edit-memory").addEventListener("click", () => editMemory(m));
    row.querySelector(".delete-memory").addEventListener("click", () => deleteMemory(m));
    wrap.appendChild(row);
  });
}
function editMemory(m) {
  $("memory-id").value = m.id;
  $("memory-title").value = m.title || "";
  $("memory-date").value = m.memory_date || "";
  $("memory-description").value = m.description || "";
  $("memory-type").value = m.kind;
  $("memory-url").value = m.video_url || "";
  $("memory-location").value = m.location_text || "";
  const coords = getCoordinates(m);
  $("memory-lat").value = coords ? coords[0] : "";
  $("memory-lng").value = coords ? coords[1] : "";
  $("selected-coordinates").textContent = coords ? "Punto guardado: "+coords.join(", ") : "Para marcarlo, abre el mapa y pulsa sobre el lugar exacto.";
  updateExtraFields();
  $("memory-form-title").textContent = "Editar recuerdo";
  $("save-memory").textContent = "Guardar cambios";
  $("cancel-edit").classList.remove("hidden");
  showScreen("admin");
  window.scrollTo({top:0,behavior:"smooth"});
}
async function deleteMemory(m) {
  if (!confirm('¿Seguro que quieres borrar "'+m.title+'"?')) return;
  try {
    const { error } = await supabase.from("memories").delete().eq("id",m.id);
    if (error) throw error;
    if (m.image_url) await supabase.storage.from("memory-photos").remove([m.image_url]);
    message("admin-message","Recuerdo eliminado.");
    await loadMemories();
  } catch (error) { message("admin-message",error.message || "No se pudo borrar."); }
}

$("memory-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!isAdmin || visitorPreview) return;
  const btn = $("save-memory");
  btn.disabled = true;
  message("admin-message","Guardando recuerdo(s)...");
  const uploadedPaths = [];
  try {
    const kind = $("memory-type").value;
    const oldId = $("memory-id").value;
    const old = memories.find(m => String(m.id) === oldId);
    const files = [...($("memory-file").files || [])];
    if (files.some(file => !file.type.startsWith("image/"))) throw new Error("Selecciona únicamente imágenes.");
    if (oldId && files.length > 1) throw new Error("Al editar un recuerdo, selecciona como máximo una foto.");
    const lat = $("memory-lat").value ? Number($("memory-lat").value) : null;
    const lng = $("memory-lng").value ? Number($("memory-lng").value) : null;
    if (kind === "place" && (lat === null || lng === null)) throw new Error("Primero elige un punto en el mapa.");

    const basePayload = {
      title:$("memory-title").value.trim(),
      description:$("memory-description").value.trim(),
      memory_date:$("memory-date").value,
      kind,
      video_url:kind === "video" ? $("memory-url").value.trim() || null : null,
      location_text:kind === "place" ? $("memory-location").value.trim() || null : null,
      latitude:kind === "place" ? lat : null,
      longitude:kind === "place" ? lng : null,
      folder_id:kind === "photo" ? ($("memory-folder-select")?.value || null) : null,
      created_by:currentUser.id
    };

    if (files.length > 1) {
      if (kind !== "photo") throw new Error("La selección múltiple está disponible para recuerdos de tipo Foto / álbum.");
      for (let i=0; i<files.length; i++) {
        const file=files[i];
        const ext=file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"") || "jpg";
        const path=currentUser.id+"/"+crypto.randomUUID()+"."+ext;
        const {error:uploadError}=await supabase.storage.from("memory-photos").upload(path,file,{upsert:false});
        if(uploadError) throw uploadError;
        uploadedPaths.push(path);
        const fileTitle=file.name.replace(/\.[^.]+$/,"");
        const title=basePayload.title ? basePayload.title+" — "+fileTitle : fileTitle;
        const {error:insertError}=await supabase.from("memories").insert({...basePayload,title,image_url:path});
        if(insertError) throw insertError;
        message("admin-message","Guardando foto "+(i+1)+" de "+files.length+"...");
      }
    } else {
      let imageUrl=old?.image_url || null;
      if(files.length===1){
        const file=files[0];
        const ext=file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"") || "jpg";
        const path=currentUser.id+"/"+crypto.randomUUID()+"."+ext;
        const {error:uploadError}=await supabase.storage.from("memory-photos").upload(path,file,{upsert:false});
        if(uploadError) throw uploadError;
        uploadedPaths.push(path);
        imageUrl=path;
      }
      const payload={...basePayload,image_url:imageUrl};
      const query=oldId ? supabase.from("memories").update(payload).eq("id",oldId) : supabase.from("memories").insert(payload);
      const {error}=await query;
      if(error) throw error;
    }

    resetMemoryForm();
    message("admin-message",files.length>1 ? files.length+" fotos guardadas correctamente. ♡" : "Recuerdo guardado. ♡");
    await loadMemories();
  } catch (error) {
    if(uploadedPaths.length) await supabase.storage.from("memory-photos").remove(uploadedPaths);
    message("admin-message",error.message || "No se pudo guardar.");
  } finally { btn.disabled = false; }
});

async function showApp(user) {
  const isNewUser = currentUser?.id !== user.id;
  currentUser = user;
  // Solo elegimos el modo inicial al entrar con una cuenta nueva.
  // Las renovaciones de sesión nunca deben cambiar el modo elegido por el usuario.
  if (isNewUser) visitorPreview = true;
  try {
    await loadProfile(user);
    $("auth-screen").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("preview-banner").classList.toggle("hidden", !isAdmin || !visitorPreview);
    updateAdminControls();
    const requestedScreen = location.hash.slice(1);
    const allowedScreens = ["home","photos","diary","map","plans","widgets","help","admin"];
    showScreen(allowedScreens.includes(requestedScreen) ? requestedScreen : "home");
    updateCounter();
    await loadMemories();
    await loadCoupleWidgets();
    if (map) renderMapMarkers();
  } catch (error) {
    await supabase.auth.signOut();
    $("app").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
    message("auth-message",error.message);
  }
}
supabase.auth.onAuthStateChange((event,session) => {
  if (session?.user) {
    // INITIAL_SESSION cubre la sesión ya guardada y SIGNED_IN los accesos nuevos.
    // No consultamos getSession() en paralelo: eso provocaba dos showApp()
    // simultáneos y podía devolver al usuario al modo visitante/pantalla inicial.
    if (currentUser?.id === session.user.id) return;
    if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
      showApp(session.user);
    }
  } else if (event === "SIGNED_OUT") {
    currentUser = null; isAdmin = false; visitorPreview = false;
    $("app").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
  }
});
updateCounter();
