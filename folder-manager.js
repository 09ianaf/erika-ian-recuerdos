import { supabase } from "./supabase.js";
const $=id=>document.getElementById(id);
let user=null,admin=false,folders=[],opened=null,mapRef=null,mapMarkers=null,picking=false;
const say=(id,t)=>{const e=$(id);if(e)e.textContent=t||"";};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateText=s=>s?new Date(s+"T12:00:00").toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"}):"";
async function signed(path){if(!path)return null;const {data}=await supabase.storage.from("memory-photos").createSignedUrl(path,3600);return data?.signedUrl||null;}
async function load(){
 const {data,error}=await supabase.from("memory_folders").select("*").order("memory_date",{ascending:false});
 if(error){say("folder-admin-message","No se pudieron cargar las carpetas. Ejecuta primero el SQL de carpetas en Supabase.");return;}
 folders=data||[];await renderBrowser();renderAdmin();renderMap();
}
let folderViewerItems=[];
function openFolderViewer(items,index){
 folderViewerItems=items;
 let viewer=document.getElementById("folder-photo-viewer");
 if(!viewer){
  viewer=document.createElement("div");viewer.id="folder-photo-viewer";viewer.className="folder-photo-viewer";
  viewer.innerHTML='<button type="button" class="folder-viewer-close" aria-label="Cerrar">×</button><button type="button" class="folder-viewer-prev" aria-label="Anterior">‹</button><div class="folder-viewer-stage"></div><button type="button" class="folder-viewer-next" aria-label="Siguiente">›</button>';
  document.body.append(viewer);
  viewer.querySelector(".folder-viewer-close").onclick=()=>viewer.classList.remove("is-open");
  viewer.querySelector(".folder-viewer-prev").onclick=()=>showFolderViewer((Number(viewer.dataset.index)||0)-1);
  viewer.querySelector(".folder-viewer-next").onclick=()=>showFolderViewer((Number(viewer.dataset.index)||0)+1);
  viewer.addEventListener("click",e=>{if(e.target===viewer)viewer.classList.remove("is-open");});
  document.addEventListener("keydown",e=>{if(!viewer.classList.contains("is-open"))return;if(e.key==="Escape")viewer.classList.remove("is-open");if(e.key==="ArrowLeft")showFolderViewer((Number(viewer.dataset.index)||0)-1);if(e.key==="ArrowRight")showFolderViewer((Number(viewer.dataset.index)||0)+1);});
 }
 viewer.classList.add("is-open");showFolderViewer(index);
}
function showFolderViewer(index){
 const viewer=document.getElementById("folder-photo-viewer");if(!viewer||!folderViewerItems.length)return;
 const total=folderViewerItems.length;index=(index+total)%total;viewer.dataset.index=String(index);
 const item=folderViewerItems[index],stage=viewer.querySelector(".folder-viewer-stage");
 stage.innerHTML=item.url?(item.kind==="video"?'<video controls autoplay playsinline src="'+esc(item.url)+'"></video>':'<img src="'+esc(item.url)+'" alt="">'):'<p>No se pudo cargar este archivo.</p>';
 viewer.querySelector(".folder-viewer-prev").hidden=total<2;viewer.querySelector(".folder-viewer-next").hidden=total<2;
}
async function renderBrowser(){
 const root=$("folder-browser");if(!root)return;root.innerHTML="";
 root.classList.toggle("folder-browser-open",Boolean(opened));
 if(opened){
  const f=folders.find(x=>x.id===opened);if(!f){opened=null;return renderBrowser();}
  const {data:items,error}=await supabase.from("memories").select("*").eq("folder_id",f.id).order("memory_date",{ascending:false});
  if(error){root.textContent="No se pudieron cargar los archivos.";return;}
  const bar=document.createElement("div");bar.className="folder-toolbar";bar.innerHTML='<button type="button">← Todas las carpetas</button>';bar.querySelector("button").onclick=()=>{opened=null;renderBrowser();};root.append(bar);
  const box=document.createElement("section");box.className="folder-detail";const cover=await signed(f.cover_image_url);
  box.innerHTML=(cover?'<img class="folder-cover" style="border-radius:10px;margin-bottom:14px" src="'+esc(cover)+'" alt="">':'')+'<h3>'+esc(f.name)+'</h3><p class="folder-detail-meta">'+dateText(f.memory_date)+(f.location_text?' · '+esc(f.location_text):'')+'</p>'+(f.description?'<p>'+esc(f.description)+'</p>':'')+'<div class="folder-media-grid"></div>';root.append(box);
  const grid=box.querySelector(".folder-media-grid");if(!items.length){grid.innerHTML='<p class="empty-state">Todavía no hay archivos en esta carpeta.</p>';return;}
  const media=[];
  for(const item of items){const url=await signed(item.image_url),card=document.createElement("button");card.type="button";card.className="folder-media-item";card.setAttribute("aria-label",item.kind==="video"?"Abrir vídeo":"Ver foto");
   if(url&&item.kind==="video")card.innerHTML='<video muted playsinline preload="metadata" src="'+esc(url)+'"></video><span class="folder-video-mark">▶</span>';else if(url)card.innerHTML='<img loading="lazy" src="'+esc(url)+'" alt="">';else card.innerHTML='<div class="memory-no-image">♡</div>';
   const index=media.length;media.push({url,kind:item.kind||"photo",title:item.title||"Recuerdo"});
   card.addEventListener("click",()=>openFolderViewer(media,index));
   grid.append(card);
  }return;
 }
 if(!folders.length){root.innerHTML='<p class="empty-state">Todavía no hay carpetas. Podéis crearlas desde el panel de administración. ♡</p>';return;}
 for(const f of folders){const card=document.createElement("article"),cover=await signed(f.cover_image_url);card.className="folder-card";
  card.innerHTML=(cover?'<img class="folder-cover" src="'+esc(cover)+'" alt="">':'<div class="folder-cover">♡</div>')+'<div class="folder-card-body"><h3>'+esc(f.name)+'</h3><p class="folder-date">'+dateText(f.memory_date)+'</p>'+(f.location_text?'<p>⌖ '+esc(f.location_text)+'</p>':'')+'<p>'+(f.description?esc(f.description):"Abrir carpeta")+'</p></div>';
  card.onclick=()=>{opened=f.id;renderBrowser();};root.append(card);
 }
}
let managedFolderId=null;
async function renderManagedFolderMedia(folderId,host){
 host.innerHTML='<p class="map-hint">Cargando fotos...</p>';
 const {data:items,error}=await supabase.from("memories").select("*").eq("folder_id",folderId).order("memory_date",{ascending:false});
 if(error){host.textContent="No se pudieron cargar las fotos: "+error.message;return;}
 host.innerHTML="";
 if(!items?.length){host.innerHTML='<p class="map-hint">Esta carpeta todavía no tiene fotos ni vídeos.</p>';return;}
 for(const item of items){
  const card=document.createElement("article");card.className="folder-managed-item";
  const preview=document.createElement("div");preview.className="folder-managed-preview";
  const url=await signed(item.image_url);
  if(url&&item.kind==="video"){const video=document.createElement("video");video.src=url;video.muted=true;video.preload="metadata";video.playsInline=true;preview.append(video);}
  else if(url){const img=document.createElement("img");img.src=url;img.alt=item.title||"Foto";preview.append(img);}
  else preview.textContent="♡";
  const info=document.createElement("div");info.className="folder-managed-info";
  const title=document.createElement("strong");title.textContent=item.title||"Sin título";
  const meta=document.createElement("small");meta.textContent=(item.kind==="video"?"Vídeo":"Foto")+" · "+dateText(item.memory_date);
  info.append(title,meta);
  const actions=document.createElement("div");actions.className="folder-managed-actions";
  const editBtn=document.createElement("button");editBtn.type="button";editBtn.className="secondary-btn";editBtn.textContent="Editar";
  const deleteBtn=document.createElement("button");deleteBtn.type="button";deleteBtn.className="danger-btn";deleteBtn.textContent="Eliminar";
  actions.append(editBtn,deleteBtn);
  const head=document.createElement("div");head.className="folder-managed-head";head.append(preview,info,actions);
  const editor=document.createElement("form");editor.className="folder-managed-editor hidden";
  editor.innerHTML='<label>Título</label><input name="title" maxlength="90" required value="'+esc(item.title||"")+'"><label>Fecha</label><input name="date" type="date" required value="'+esc(item.memory_date||"")+'"><label>Descripción</label><textarea name="description" rows="2" maxlength="500">'+esc(item.description||"")+'</textarea><label>Sustituir archivo (opcional)</label><input name="file" type="file" accept="'+(item.kind==="video"?"video/*":"image/*")+'"><div class="folder-managed-editor-actions"><button type="submit" class="primary-btn">Guardar cambios</button><button type="button" class="secondary-btn cancel-managed-edit">Cancelar</button></div><p class="notice" aria-live="polite"></p>';
  editBtn.onclick=()=>editor.classList.toggle("hidden");
  editor.querySelector(".cancel-managed-edit").onclick=()=>editor.classList.add("hidden");
  editor.addEventListener("submit",async e=>{
   e.preventDefault();if(!admin||!user)return;
   const save=editor.querySelector('[type="submit"]'),notice=editor.querySelector(".notice"),file=editor.elements.file.files[0];save.disabled=true;notice.textContent="Guardando cambios...";
   let newPath=null;
   try{
    if(file){
     const valid=item.kind==="video"?file.type.startsWith("video/"):file.type.startsWith("image/");
     if(!valid)throw Error(item.kind==="video"?"Selecciona un vídeo.":"Selecciona una imagen.");
     const ext=(file.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,"")||"bin";
     newPath=user.id+"/folders/"+folderId+"/"+crypto.randomUUID()+"."+ext;
     const {error:uploadError}=await supabase.storage.from("memory-photos").upload(newPath,file,{upsert:false});
     if(uploadError)throw uploadError;
    }
    const payload={title:editor.elements.namedItem("title").value.trim(),memory_date:editor.elements.namedItem("date").value,description:editor.elements.namedItem("description").value.trim()};
    if(newPath)payload.image_url=newPath;
    const {error:updateError}=await supabase.from("memories").update(payload).eq("id",item.id).eq("folder_id",folderId);
    if(updateError)throw updateError;
    if(newPath&&item.image_url)await supabase.storage.from("memory-photos").remove([item.image_url]);
    await renderManagedFolderMedia(folderId,host);
    say("folder-admin-message","Foto actualizada correctamente. ♡");
   }catch(err){
    if(newPath)await supabase.storage.from("memory-photos").remove([newPath]);
    notice.textContent=err.message||"No se pudo guardar.";
   }finally{save.disabled=false;}
  });
  deleteBtn.onclick=async()=>{
   if(!admin||!confirm('¿Eliminar "'+(item.title||"esta foto")+'" definitivamente?'))return;
   deleteBtn.disabled=true;
   const {error:deleteError}=await supabase.from("memories").delete().eq("id",item.id).eq("folder_id",folderId);
   if(deleteError){say("folder-admin-message",deleteError.message);deleteBtn.disabled=false;return;}
   if(item.image_url)await supabase.storage.from("memory-photos").remove([item.image_url]);
   await renderManagedFolderMedia(folderId,host);
   say("folder-admin-message","Foto eliminada.");
  };
  card.append(head,editor);host.append(card);
 }
}
function renderAdmin(){
 const list=$("folder-admin-list"),select=$("folder-upload-select"),memorySelect=$("memory-folder-select");if(select)select.innerHTML=folders.map(f=>'<option value="'+esc(f.id)+'">'+esc(f.name)+'</option>').join("");if(memorySelect){const selected=memorySelect.value;memorySelect.innerHTML='<option value="">Sin carpeta</option>'+folders.map(f=>'<option value="'+esc(f.id)+'">'+esc(f.name)+'</option>').join("");if(folders.some(f=>f.id===selected))memorySelect.value=selected;}
 $("folder-upload-panel")?.classList.toggle("hidden",!admin||!folders.length);
 if(!list)return;list.innerHTML="";if(!admin)return;
 if(!folders.length){list.innerHTML='<p class="empty-state">Todavía no hay carpetas creadas.</p>';return;}
 folders.forEach(f=>{const row=document.createElement("div");row.className="folder-admin-row";row.innerHTML='<div><strong>'+esc(f.name)+'</strong><small>'+dateText(f.memory_date)+(f.location_text?' · '+esc(f.location_text):'')+'</small></div><div class="folder-admin-actions"><button class="folder-edit" type="button">Editar</button><button class="folder-delete" type="button">Borrar</button></div>';
  row.querySelector(".folder-edit").onclick=()=>edit(f);row.querySelector(".folder-delete").onclick=()=>removeFolder(f);
  const manageBtn=document.createElement("button");manageBtn.type="button";manageBtn.className="folder-manage-media";manageBtn.textContent=managedFolderId===f.id?"Ocultar fotos":"Gestionar fotos";
  row.querySelector(".folder-admin-actions").append(manageBtn);
  const mediaHost=document.createElement("div");mediaHost.className="folder-managed-list"+(managedFolderId===f.id?"":" hidden");mediaHost.id="managed-media-"+f.id;
  const wrap=document.createElement("div");wrap.className="folder-admin-group";wrap.append(row,mediaHost);list.append(wrap);
  manageBtn.onclick=()=>{managedFolderId=managedFolderId===f.id?null:f.id;renderAdmin();};
  if(managedFolderId===f.id)renderManagedFolderMedia(f.id,mediaHost);
 });
}
function edit(f){$("folder-id").value=f.id;$("folder-name").value=f.name;$("folder-date").value=f.memory_date;$("folder-location").value=f.location_text||"";$("folder-description").value=f.description||"";$("folder-lat").value=f.latitude??"";$("folder-lng").value=f.longitude??"";$("folder-location-status").textContent=f.latitude!=null?"Punto del mapa guardado.":"Ubicación en el mapa opcional.";$("save-folder").textContent="Guardar cambios";$("cancel-folder-edit").classList.remove("hidden");}
function reset(){ $("folder-form").reset();$("folder-id").value="";$("folder-lat").value="";$("folder-lng").value="";$("folder-location-status").textContent="Ubicación en el mapa opcional.";$("save-folder").textContent="Crear carpeta ♡";$("cancel-folder-edit").classList.add("hidden");}
$("cancel-folder-edit")?.addEventListener("click",reset);
$("folder-pick-location")?.addEventListener("click",()=>{
 picking=true;say("folder-location-status","Abriendo el mapa. Pulsa en el lugar que quieres asociar a esta carpeta.");
 document.querySelector('[data-screen="map"]')?.click();
 if(mapRef)mapRef.on("click",e=>{if(!picking)return;picking=false;$("folder-lat").value=e.latlng.lat.toFixed(6);$("folder-lng").value=e.latlng.lng.toFixed(6);$("folder-location-status").textContent="Ubicación seleccionada en el mapa. Guarda la carpeta para conservarla.";document.querySelector('[data-screen="admin"]')?.click();});
});
window.addEventListener("app:map-ready",e=>{mapRef=e.detail.map;mapRef.on("click",e=>{if(!picking)return;picking=false;$("folder-lat").value=e.latlng.lat.toFixed(6);$("folder-lng").value=e.latlng.lng.toFixed(6);$("folder-location-status").textContent="Ubicación seleccionada en el mapa. Guarda la carpeta para conservarla.";document.querySelector('[data-screen="admin"]')?.click();});renderMap();});
function renderMap(){
 const host=$("folder-map-list");if(host){host.innerHTML="";const placed=folders.filter(f=>f.latitude!=null&&f.longitude!=null);
  if(!placed.length)host.innerHTML='<p class="map-hint">Las carpetas vinculadas a un punto aparecerán aquí.</p>';
  placed.forEach(f=>{const el=document.createElement("article");el.className="folder-map-item";el.innerHTML='<strong>'+esc(f.name)+'</strong><p>'+dateText(f.memory_date)+(f.location_text?' · '+esc(f.location_text):'')+'</p>';host.append(el);});
 }
 if(mapRef&&window.L){if(!mapMarkers)mapMarkers=L.layerGroup().addTo(mapRef);mapMarkers.clearLayers();folders.forEach(f=>{if(f.latitude==null||f.longitude==null)return;L.marker([Number(f.latitude),Number(f.longitude)]).bindPopup("<strong>"+esc(f.name)+"</strong><br>"+esc(dateText(f.memory_date))).addTo(mapMarkers);});}
}
async function removeFolder(f){
 if(!confirm('¿Borrar la carpeta "'+f.name+'"? Los recuerdos se conservarán sin carpeta.'))return;
 const {error}=await supabase.from("memory_folders").delete().eq("id",f.id);if(error){say("folder-admin-message",error.message);return;}
 if(f.cover_image_url)await supabase.storage.from("memory-photos").remove([f.cover_image_url]);if(opened===f.id)opened=null;await load();say("folder-admin-message","Carpeta eliminada; los archivos se han conservado.");
}
$("folder-form")?.addEventListener("submit",async e=>{
 e.preventDefault();if(!admin)return;say("folder-admin-message","Guardando carpeta...");
 const id=$("folder-id").value,old=folders.find(f=>f.id===id);let cover=old?.cover_image_url||null;
 try{
  const file=$("folder-cover").files[0];if(file){if(!file.type.startsWith("image/"))throw Error("La portada debe ser una imagen.");const path=user.id+"/folders/"+crypto.randomUUID()+"."+((file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,""));const {error}=await supabase.storage.from("memory-photos").upload(path,file);if(error)throw error;cover=path;}
  const payload={name:$("folder-name").value.trim(),memory_date:$("folder-date").value,location_text:$("folder-location").value.trim()||null,description:$("folder-description").value.trim()||null,cover_image_url:cover,latitude:$("folder-lat").value?Number($("folder-lat").value):null,longitude:$("folder-lng").value?Number($("folder-lng").value):null,created_by:user.id};
  const result=id?await supabase.from("memory_folders").update(payload).eq("id",id):await supabase.from("memory_folders").insert(payload);if(result.error)throw result.error;
  reset();await load();say("folder-admin-message","Carpeta guardada correctamente. ♡");
 }catch(err){say("folder-admin-message",err.message||"No se pudo guardar la carpeta.");}
});
$("upload-folder-files")?.addEventListener("click",async()=>{
 if(!admin||!user)return;const folderId=$("folder-upload-select").value,files=[...($("folder-files").files||[])];if(!folderId||!files.length){say("folder-upload-message","Elige una carpeta y al menos un archivo.");return;}
 const btn=$("upload-folder-files");btn.disabled=true;let done=0;
 try{for(const file of files){const img=file.type.startsWith("image/"),vid=file.type.startsWith("video/");if(!img&&!vid)throw Error("Archivo no admitido: "+file.name);
  const ext=(file.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,""),path=user.id+"/folders/"+folderId+"/"+crypto.randomUUID()+"."+ext;
  const {error:up}=await supabase.storage.from("memory-photos").upload(path,file);if(up)throw up;
  const {error:db}=await supabase.from("memories").insert({title:file.name.replace(/\.[^.]+$/,""),description:"",memory_date:new Date().toISOString().slice(0,10),kind:vid?"video":"photo",image_url:path,folder_id:folderId,created_by:user.id});
  if(db){await supabase.storage.from("memory-photos").remove([path]);throw db;}done++;say("folder-upload-message","Subiendo "+done+" de "+files.length+"...");
 }
 $("folder-files").value="";say("folder-upload-message",done+" archivo(s) añadidos. ♡");await load();
 }catch(err){say("folder-upload-message","Subidos "+done+" de "+files.length+". "+(err.message||"Error al subir."));}finally{btn.disabled=false;}
});
async function setUser(u){user=u;admin=false;if(u){const {data}=await supabase.from("profiles").select("role,active").eq("id",u.id).maybeSingle();admin=!!data&&data.active===true&&data.role==="admin";}
 $("folder-admin")?.classList.toggle("hidden",!admin);await load();}
window.addEventListener("app:admin-mode",e=>{admin=!!e.detail?.active;$("folder-admin")?.classList.toggle("hidden",!admin);renderAdmin();});
supabase.auth.onAuthStateChange((_event,session)=>setTimeout(()=>setUser(session?.user||null),0));
const {data:{session}}=await supabase.auth.getSession();await setUser(session?.user||null);
