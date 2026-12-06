import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[ch]));

let currentUser = null;
let places = [];
let plans = [];
let plansMap = null;
let placeMarkers = null;
let selectedCoords = null;
let editingPlaceId = null;
let editingPlanId = null;
let activeView = null;

function note(id, text) {
  const el = $(id);
  if (el) el.textContent = text || "";
}

function resetPlaceForm() {
  $("plans-place-form")?.reset();
  editingPlaceId = null;
  selectedCoords = null;
  $("plans-place-form")?.classList.add("hidden");
  $("plans-place-form-title").textContent = "Añadir un destino";
  $("plans-place-save").textContent = "Guardar lugar ♡";
  $("plans-place-cancel").classList.add("hidden");
  note("plans-place-message", "");
  note("plans-map-hint", "Toca un punto del mapa para añadir un destino. ♡");
}

function resetPlanForm() {
  $("plans-note-form")?.reset();
  editingPlanId = null;
  $("plans-note-form-title").textContent = "Añadir un plan";
  $("plans-note-save").textContent = "Guardar plan ♡";
  $("plans-note-cancel").classList.add("hidden");
  note("plans-note-message", "");
}

function showSubfolder(view) {
  activeView = view;
  $("plans-folders").classList.add("hidden");
  $("plans-map-view").classList.toggle("hidden", view !== "map");
  $("plans-list-view").classList.toggle("hidden", view !== "list");
  if (view === "map") {
    ensurePlansMap();
    setTimeout(() => plansMap?.invalidateSize(), 160);
    loadPlaces();
  } else {
    loadPlans();
  }
}

function showPlansLanding() {
  activeView = null;
  $("plans-folders").classList.remove("hidden");
  $("plans-map-view").classList.add("hidden");
  $("plans-list-view").classList.add("hidden");
}

document.querySelectorAll("[data-plans-open]").forEach(button => {
  button.addEventListener("click", () => showSubfolder(button.dataset.plansOpen));
});
document.querySelectorAll("[data-plans-back]").forEach(button => {
  button.addEventListener("click", showPlansLanding);
});

function ensurePlansMap() {
  if (plansMap || !window.L || !$("plans-map")) return;
  plansMap = L.map("plans-map").setView([25, 0], 2);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(plansMap);
  placeMarkers = L.layerGroup().addTo(plansMap);
  plansMap.on("click", event => {
    selectedCoords = event.latlng;
    editingPlaceId = null;
    $("plans-place-form").reset();
    $("plans-place-form").classList.remove("hidden");
    $("plans-place-form-title").textContent = "Añadir un destino";
    $("plans-place-save").textContent = "Guardar lugar ♡";
    $("plans-place-cancel").classList.add("hidden");
    note("plans-map-hint", "Punto seleccionado: " + event.latlng.lat.toFixed(5) + ", " + event.latlng.lng.toFixed(5));
    note("plans-place-message", "");
  });
}

async function loadPlaces() {
  if (!currentUser) return;
  const { data, error } = await supabase.from("couple_places").select("*").order("created_at", { ascending: false });
  if (error) {
    note("plans-place-message", error.message || "No se pudieron cargar los lugares.");
    return;
  }
  places = data || [];
  renderPlaces();
}

function renderPlaces() {
  const host = $("plans-place-list");
  if (!host) return;
  host.innerHTML = "";
  if (placeMarkers) placeMarkers.clearLayers();

  if (!places.length) {
    host.innerHTML = '<p class="empty-state">Todavía no hay destinos guardados. Marca el primero en el mapa. ♡</p>';
    return;
  }

  places.forEach(place => {
    const coords = [Number(place.latitude), Number(place.longitude)];
    if (placeMarkers && coords.every(Number.isFinite)) {
      const marker = L.marker(coords).addTo(placeMarkers);
      marker.bindPopup("<strong>" + esc(place.title) + "</strong>" +
        (place.location_text ? "<p>" + esc(place.location_text) + "</p>" : "") +
        (place.note ? "<p>" + esc(place.note) + "</p>" : ""));
    }

    const card = document.createElement("article");
    card.className = "plans-place-card";
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = place.title;
    const location = document.createElement("small");
    location.textContent = place.location_text || (coords[0].toFixed(4) + ", " + coords[1].toFixed(4));
    const description = document.createElement("p");
    description.textContent = place.note || "";
    content.append(title, location, description);

    const actions = document.createElement("div");
    actions.className = "plans-item-actions";
    const show = document.createElement("button");
    show.type = "button";
    show.className = "secondary-btn";
    show.textContent = "Ver en mapa";
    show.addEventListener("click", () => {
      plansMap?.setView(coords, Math.max(plansMap.getZoom(), 8));
      if (placeMarkers) placeMarkers.eachLayer(marker => {
        if (marker.getLatLng().lat === coords[0] && marker.getLatLng().lng === coords[1]) marker.openPopup();
      });
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary-btn";
    edit.textContent = "Editar";
    edit.addEventListener("click", () => editPlace(place));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger-btn";
    remove.textContent = "Eliminar";
    remove.addEventListener("click", () => deletePlace(place));
    actions.append(show, edit, remove);
    card.append(content, actions);
    host.append(card);
  });
}

function editPlace(place) {
  editingPlaceId = place.id;
  selectedCoords = { lat: Number(place.latitude), lng: Number(place.longitude) };
  $("plans-place-title").value = place.title || "";
  $("plans-place-location").value = place.location_text || "";
  $("plans-place-note").value = place.note || "";
  $("plans-place-form-title").textContent = "Editar destino";
  $("plans-place-save").textContent = "Guardar cambios";
  $("plans-place-cancel").classList.remove("hidden");
  $("plans-place-form").classList.remove("hidden");
  note("plans-map-hint", "Puedes guardar los cambios o pulsar otro punto del mapa para cambiar la ubicación.");
  plansMap?.setView([selectedCoords.lat, selectedCoords.lng], Math.max(plansMap.getZoom(), 8));
}

async function deletePlace(place) {
  if (!confirm('¿Eliminar "' + place.title + '" del mapa?')) return;
  const { error } = await supabase.from("couple_places").delete().eq("id", place.id);
  if (error) {
    note("plans-place-message", error.message || "No se pudo eliminar el lugar.");
    return;
  }
  if (editingPlaceId === place.id) resetPlaceForm();
  await loadPlaces();
}

$("plans-place-cancel")?.addEventListener("click", resetPlaceForm);
$("plans-place-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser || !selectedCoords) {
    note("plans-place-message", "Primero toca el mapa para elegir el punto.");
    return;
  }
  const button = $("plans-place-save");
  button.disabled = true;
  note("plans-place-message", "Guardando lugar...");
  const payload = {
    title: $("plans-place-title").value.trim(),
    location_text: $("plans-place-location").value.trim() || null,
    note: $("plans-place-note").value.trim() || null,
    latitude: Number(selectedCoords.lat),
    longitude: Number(selectedCoords.lng),
    updated_at: new Date().toISOString()
  };
  try {
    const result = editingPlaceId
      ? await supabase.from("couple_places").update(payload).eq("id", editingPlaceId)
      : await supabase.from("couple_places").insert(payload);
    if (result.error) throw result.error;
    resetPlaceForm();
    await loadPlaces();
  } catch (error) {
    note("plans-place-message", error.message || "No se pudo guardar el lugar.");
  } finally {
    button.disabled = false;
  }
});

async function loadPlans() {
  if (!currentUser) return;
  const { data, error } = await supabase.from("couple_plans").select("*").order("created_at", { ascending: false });
  if (error) {
    note("plans-note-message", error.message || "No se pudieron cargar los planes.");
    return;
  }
  plans = data || [];
  renderPlans();
}

function renderPlans() {
  const host = $("plans-note-list");
  if (!host) return;
  host.innerHTML = "";
  const completed = plans.filter(plan => plan.completed).length;
  $("plans-progress").textContent = completed + " de " + plans.length + " completados";
  const ordered = [...plans].sort((a, b) =>
    Number(Boolean(a.completed)) - Number(Boolean(b.completed)) ||
    new Date(b.created_at) - new Date(a.created_at)
  );
  if (!ordered.length) {
    host.innerHTML = '<p class="empty-state">Todavía no hay planes. Añadid el primero. ♡</p>';
    return;
  }

  ordered.forEach(plan => {
    const card = document.createElement("article");
    card.className = "plans-note-card" + (plan.completed ? " is-complete" : "");
    const top = document.createElement("div");
    top.className = "plans-note-top";
    const label = document.createElement("label");
    label.className = "plans-complete-toggle";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(plan.completed);
    checkbox.setAttribute("aria-label", "Marcar " + plan.title + " como hecho");
    checkbox.addEventListener("change", async () => {
      checkbox.disabled = true;
      const { error } = await supabase.from("couple_plans").update({
        completed: checkbox.checked,
        updated_at: new Date().toISOString()
      }).eq("id", plan.id);
      if (error) {
        note("plans-note-message", error.message || "No se pudo actualizar el plan.");
      }
      await loadPlans();
    });
    const state = document.createElement("span");
    state.textContent = plan.completed ? "Hecho" : "Por hacer";
    label.append(checkbox, state);
    const title = document.createElement("h4");
    title.textContent = plan.title;
    top.append(label, title);
    card.append(top);
    if (plan.description) {
      const description = document.createElement("p");
      description.textContent = plan.description;
      card.append(description);
    }
    const actions = document.createElement("div");
    actions.className = "plans-item-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary-btn";
    edit.textContent = "Editar";
    edit.addEventListener("click", () => editPlan(plan));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger-btn";
    remove.textContent = "Eliminar";
    remove.addEventListener("click", () => deletePlan(plan));
    actions.append(edit, remove);
    card.append(actions);
    host.append(card);
  });
}

function editPlan(plan) {
  editingPlanId = plan.id;
  $("plans-note-title").value = plan.title || "";
  $("plans-note-description").value = plan.description || "";
  $("plans-note-form-title").textContent = "Editar plan";
  $("plans-note-save").textContent = "Guardar cambios";
  $("plans-note-cancel").classList.remove("hidden");
  $("plans-note-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deletePlan(plan) {
  if (!confirm('¿Eliminar el plan "' + plan.title + '"?')) return;
  const { error } = await supabase.from("couple_plans").delete().eq("id", plan.id);
  if (error) {
    note("plans-note-message", error.message || "No se pudo eliminar el plan.");
    return;
  }
  if (editingPlanId === plan.id) resetPlanForm();
  await loadPlans();
}

$("plans-note-cancel")?.addEventListener("click", resetPlanForm);
$("plans-note-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser) return;
  const button = $("plans-note-save");
  button.disabled = true;
  note("plans-note-message", "Guardando plan...");
  const payload = {
    title: $("plans-note-title").value.trim(),
    description: $("plans-note-description").value.trim() || null,
    updated_at: new Date().toISOString()
  };
  try {
    const result = editingPlanId
      ? await supabase.from("couple_plans").update(payload).eq("id", editingPlanId)
      : await supabase.from("couple_plans").insert(payload);
    if (result.error) throw result.error;
    resetPlanForm();
    await loadPlans();
  } catch (error) {
    note("plans-note-message", error.message || "No se pudo guardar el plan.");
  } finally {
    button.disabled = false;
  }
});

window.addEventListener("app:screen-change", event => {
  if (event.detail?.name !== "plans") return;
  if (activeView === "map") {
    ensurePlansMap();
    setTimeout(() => plansMap?.invalidateSize(), 160);
    loadPlaces();
  } else if (activeView === "list") {
    loadPlans();
  } else {
    showPlansLanding();
  }
});

async function setUser(user) {
  currentUser = user;
  if (!user) {
    places = [];
    plans = [];
    if (activeView === "map") renderPlaces();
    if (activeView === "list") renderPlans();
  }
}
supabase.auth.onAuthStateChange((_event, session) => setTimeout(() => setUser(session?.user || null), 0));
const { data: { session } } = await supabase.auth.getSession();
await setUser(session?.user || null);
