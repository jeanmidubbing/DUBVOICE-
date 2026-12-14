const SUPABASE_URL = "https://supabase.co";
const SUPABASE_KEY = "sb_publishable_OF2Bp_BZk1VfSP2kcGEfkQ_d4IIU4R6";

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let currentUser = null;
let currentProfile = null;
let currentFilter = 'ALL';
let selectedTemplate = null;
let parentDub = null;

async function init() {
  const { data: { user } } = await sb.auth.getUser();
  if (user) {
    currentUser = user;
    const { data } = await sb.from('profiles').select('*').eq('id', user.id).single();
    currentProfile = data;
    document.getElementById('authBtn').innerText = '@' + (data?.username || 'Membre');
    if (data?.is_admin) document.getElementById('adminNavBtn').classList.remove('hidden');
  }
  showFeed();
}

function openAuthModal() { document.getElementById('authModal').classList.remove('hidden'); }
function closeAuthModal() { document.getElementById('authModal').classList.add('hidden'); }

async function handleSignup() {
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  const username = document.getElementById('authUsername').value || 'Doubleur_' + Math.floor(Math.random()*9999);
  const { error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
  if (error) return alert(error.message);
  alert("Compte créé ! Tu es connecté.");
  location.reload();
}

async function handleLogin() {
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return alert(error.message);
  location.reload();
}

function setFilter(cat) {
  currentFilter = cat;
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.className = b.dataset.cat === cat ? 'filter-btn px-3 py-1 rounded-full bg-cyan-500 text-black font-bold' : 'filter-btn px-3 py-1 rounded-full bg-white/5 text-slate-300';
  });
  showFeed();
}

async function showFeed() {
  const view = document.getElementById('appView');
  view.innerHTML = `<p class="text-center text-cyan-400 animate-pulse text-sm">Recherche d'une transmission aléatoire...</p>`;
  
  const { data: dubs } = await sb.rpc('get_random_dubs', { limit_count: 15 });
  if (!dubs || dubs.length === 0) {
    view.innerHTML = `<div class="text-center p-6"><p class="text-slate-400 mb-4">Aucun doublage publié pour l'instant.</p><button onclick="showTemplates()" class="px-4 py-2 rounded-full bg-cyan-500 text-black font-bold text-sm">Être le premier à doubler</button></div>`;
    return;
  }

  const dub = dubs[0];
  const { data: author } = await sb.from('profiles').select('username').eq('id', dub.user_id).single();
  let parentTag = '';
  if (dub.parent_dub_id) {
    const { data: pDub } = await sb.from('dubs').select('user_id').eq('id', dub.parent_dub_id).single();
    if (pDub) {
      const { data: pAuthor } = await sb.from('profiles').select('username').eq('id', pDub.user_id).single();
      if (pAuthor) parentTag = `<span class="text-purple-400 text-xs block">🤝 En duo avec @${pAuthor.username}</span>`;
    }
  }

  view.innerHTML = `
    <div class="video-container bg-black rounded-2xl overflow-hidden sf-border flex flex-col justify-between">
      <video src="${dub.video_url}" controls autoplay loop playsinline class="w-full h-full object-contain"></video>
      <div class="absolute bottom-3 left-3 right-16 bg-gradient-to-t from-black/90 p-3 rounded-xl">
        <p class="font-bold text-cyan-400 text-sm">@${author?.username || 'Anonyme'}</p>
        ${parentTag}
        <p class="text-xs text-slate-200 mt-1">${dub.caption || ''}</p>
        <span class="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-white/10 text-cyan-300">${dub.dub_mode}</span>
      </div>
      <div class="absolute bottom-6 right-2 flex flex-col gap-4 items-center">
        <button onclick="likeDub('${dub.id}')" class="flex flex-col items-center"><span class="text-2xl">❤️</span><span class="text-xs">${dub.likes_count}</span></button>
        <button onclick="commentDub('${dub.id}')" class="flex flex-col items-center"><span class="text-2xl">💬</span><span class="text-xs">Avis</span></button>
        <button onclick="openDuoFromDub('${dub.id}', '${dub.video_url}')" class="flex flex-col items-center"><span class="text-2xl">🎭</span><span class="text-xs">Duo</span></button>
        <button onclick="shareDub('${dub.video_url}')" class="flex flex-col items-center"><span class="text-2xl">🔗</span><span class="text-xs">Partager</span></button>
        <button onclick="showFeed()" class="mt-2 p-2 rounded-full bg-cyan-500 text-black font-bold text-xs sf-glow">🎲 Suiv.</button>
      </div>
    </div>
  `;
}

async function showTemplates() {
  const view = document.getElementById('appView');
  let query = sb.from('rythmo_templates').select('*').order('created_at', { ascending: false });
  if (currentFilter !== 'ALL') query = query.eq('category', currentFilter);
  const { data: templates } = await query;

  view.innerHTML = `
    <div class="p-4 max-w-md mx-auto w-full">
      <h2 class="text-base font-bold text-cyan-400 mb-3">Choisis une bande rythmo à doubler</h2>
      <div class="grid grid-cols-2 gap-3">
        ${(templates || []).map(t => `
          <div class="bg-[#0d1326] p-2.5 rounded-xl sf-border flex flex-col justify-between">
            <span class="text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 self-start mb-1">${t.category}</span>
            <p class="text-xs font-bold mb-2 line-clamp-2">${t.title}</p>
            <button onclick="openStudio('${t.id}', '${t.title.replace(/'/g, "\\'")}', '${t.video_url}', null)" class="w-full py-1.5 rounded bg-cyan-500 text-black font-bold text-xs">🎙️ Doubler</button>
          </div>
        `).join('') || '<p class="text-xs text-slate-400 col-span-2">Aucune bande rythmo dans cette catégorie pour le moment.</p>'}
      </div>
    </div>
  `;
}

function openStudio(templateId, title, videoUrl, pDubId) {
  if (!currentUser) return openAuthModal();
  selectedTemplate = templateId;
  parentDub = pDubId;
  document.getElementById('studioTitle').innerText = title;
  document.getElementById('studioPreview').src = videoUrl;
  document.getElementById('downloadTemplateBtn').href = videoUrl;
  document.getElementById('studioModal').classList.remove('hidden');
}

function openDuoFromDub(dubId, videoUrl) {
  openStudio(null, "Faire un Duo", videoUrl, dubId);
}

function closeStudio() { document.getElementById('studioModal').classList.add('hidden'); }

async function publishDub() {
  const file = document.getElementById('dubFileInput').files[0];
  if (!file) return alert("Sélectionne ou enregistre d'abord ton fichier !");
  const btn = document.getElementById('publishBtn');
  btn.innerText = "Envoi en cours...";
  btn.disabled = true;

  const fileName = `${currentUser.id}/${Date.now()}_${file.name}`;
  const { error: upErr } = await sb.storage.from('videos').upload(fileName, file);
  if (upErr) { btn.disabled = false; return alert(upErr.message); }

  const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(fileName);
  const { error: dbErr } = await sb.from('dubs').insert({
    user_id: currentUser.id,
    template_id: selectedTemplate,
    parent_dub_id: parentDub,
    dub_mode: document.getElementById('dubModeSelect').value,
    video_url: publicUrl,
    caption: document.getElementById('dubCaption').value
  });

  btn.disabled = false;
  btn.innerText = "🚀 Publier sur DubVoice";
  if (dbErr) return alert(dbErr.message);
  closeStudio();
  showFeed();
}

async function likeDub(dubId) {
  if (!currentUser) return openAuthModal();
  await sb.from('likes').upsert({ user_id: currentUser.id, dub_id: dubId });
  alert("❤️ Doublage liké !");
}

async function commentDub(dubId) {
  if (!currentUser) return openAuthModal();
  const txt = prompt("Ton commentaire :");
  if (!txt) return;
  await sb.from('comments').insert({ user_id: currentUser.id, dub_id: dubId, content: txt });
  alert("💬 Commentaire ajouté !");
}

function shareDub(url) {
  navigator.clipboard.writeText(url);
  alert("🔗 Lien de la vidéo copié !");
}

async function showProfile() {
  if (!currentUser) return openAuthModal();
  const { data: myDubs } = await sb.from('dubs').select('*').eq('user_id', currentUser.id);
  document.getElementById('appView').innerHTML = `
    <div class="p-4 max-w-md mx-auto w-full">
      <div class="bg-[#0d1326] p-4 rounded-2xl sf-border mb-4 text-center">
        <h2 class="text-lg font-bold text-cyan-400">@${currentProfile?.username}</h2>
        <p class="text-xs text-slate-400 mt-1">${(myDubs || []).length} doublage(s) publié(s)</p>
      </div>
      <div class="grid grid-cols-2 gap-2">
        ${(myDubs || []).map(d => `<video src="${d.video_url}" controls class="rounded-lg bg-black aspect-[9/16]"></video>`).join('')}
      </div>
    </div>
  `;
}

function showAdmin() {
  document.getElementById('appView').innerHTML = `
    <div class="p-4 max-w-md mx-auto w-full">
      <div class="bg-[#0d1326] p-4 rounded-2xl sf-border space-y-3">
        <h2 class="font-bold text-purple-400">⚡ Ajouter une Bande Rythmo</h2>
        <input id="tplTitle" type="text" placeholder="Titre de la scène" class="w-full p-2 rounded bg-black/50 border border-white/10 text-xs" />
        <select id="tplCat" class="w-full p-2 rounded bg-black/50 border border-white/10 text-xs">
          <option value="Homme">Homme</option>
          <option value="Femme">Femme</option>
          <option value="Duo">Duo</option>
        </select>
        <input id="tplFile" type="file" accept="video/mp4,video/*" class="w-full text-xs text-slate-300" />
        <button onclick="uploadTemplate()" class="w-full py-2.5 rounded bg-purple-600 text-white font-bold text-xs">Envoyer dans la base</button>
      </div>
    </div>
  `;
}

async function uploadTemplate() {
    
