const SUPABASE_URL = "https://" + "vnetjmatoszhiiqgqqld.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZuZXRqbWF0b3N6aGlpcWdxcWxkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNTQ1MjIsImV4cCI6MjExMjgzMDUyMn0.dKcBXS9uIohX7qhS_70kEZC_UvrvAuz9O8_ZuSCjAVM";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let currentUser = null, currentProfile = null, currentFilter = 'ALL', selectedTemplate = null, parentDub = null;
let mediaRecorder = null, recordedChunks = [], recordedBlob = null, activeStream = null;

async function init() {
  try {
    const { data, error } = await sb.auth.getUser();
    if (error && error.message !== "Auth session missing!") throw error;
    if (data?.user) {
      currentUser = data.user;
      const { data: prof } = await sb.from('profiles').select('*').eq('id', currentUser.id).single();
      currentProfile = prof;
      document.getElementById('authBtn').innerText = '@' + (prof?.username || 'Membre');
      if (prof?.is_admin) document.getElementById('adminNavBtn').classList.remove('hidden');
    }
    showFeed();
  } catch (err) {
    document.getElementById('appView').innerHTML = `<div class="card" style="color:#f87171; font-size:12px;">Erreur : ${err.message}</div>`;
  }
}

function openAuth() { document.getElementById('authModal').classList.remove('hidden'); }
function closeAuth() { document.getElementById('authModal').classList.add('hidden'); }

async function handleSignup() {
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  const username = document.getElementById('authUsername').value || 'Doubleur_' + Math.floor(Math.random()*9999);
  const { error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
  if (error) return alert(error.message);
  alert("Compte créé ! Connecte-toi maintenant.");
  location.reload();
}

async function handleLogin() {
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return alert(error.message);
  location.reload();
}

function setFilter(cat, btn) {
  currentFilter = cat;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  showFeed();
}

async function showFeed() {
  const view = document.getElementById('appView');
  const { data: dubs, error } = await sb.rpc('get_random_dubs', { limit_count: 15 });
  if (error) {
    view.innerHTML = `<div class="card" style="color:#f87171; font-size:12px;">Erreur SQL : ${error.message}</div>`;
    return;
  }
  if (!dubs || dubs.length === 0) {
    view.innerHTML = `<div class="card" style="text-align:center;"><p style="color:#94a3b8; margin-bottom:12px; font-size:13px;">Aucun doublage publié pour l'instant.</p><button onclick="showTemplates()" class="btn-cyan">🎙️ Choisir une bande rythmo</button></div>`;
    return;
  }
  const dub = dubs[0];
  const { data: author } = await sb.from('profiles').select('username').eq('id', dub.user_id).single();
  let parentTag = '';
  if (dub.parent_dub_id) {
    const { data: pDub } = await sb.from('dubs').select('user_id').eq('id', dub.parent_dub_id).single();
    if (pDub) {
      const { data: pAuthor } = await sb.from('profiles').select('username').eq('id', pDub.user_id).single();
      if (pAuthor) parentTag = `<div style="color:#c084fc; font-size:11px;">🤝 Duo avec @${pAuthor.username}</div>`;
    }
  }
  view.innerHTML = `<div class="video-box"><video src="${dub.video_url}" controls autoplay loop playsinline></video><div class="overlay-info"><div style="color:#22d3ee; font-weight:700; font-size:13px;">@${author?.username || 'Anonyme'}</div>${parentTag}<div style="font-size:12px; margin-top:4px;">${dub.caption || ''}</div></div><div class="side-actions"><button onclick="likeDub('${dub.id}')">❤️<span>${dub.likes_count}</span></button><button onclick="commentDub('${dub.id}')">💬<span>Avis</span></button><button onclick="openStudio(null,'Faire un Duo','${dub.video_url}','${dub.id}')">🎭<span>Duo</span></button><button onclick="shareDub('${dub.video_url}')">🔗<span>Partager</span></button><button onclick="showFeed()" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button></div></div>`;
}

async function showTemplates() {
  const view = document.getElementById('appView');
  let query = sb.from('rythmo_templates').select('*').order('created_at', { ascending: false });
  if (currentFilter !== 'ALL') query = query.eq('category', currentFilter);
  const { data: templates } = await query;
  view.innerHTML = `<h2 style="color:#22d3ee; font-size:15px; margin-bottom:10px;">Bandes Rythmo (${currentFilter})</h2><div class="grid-2">${(templates || []).map(t => `<div class="card" style="display:flex; flex-direction:column; justify-content:space-between;"><span style="font-size:10px; color:#c084fc;">${t.category}</span><div style="font-size:12px; font-weight:bold; margin:6px 0;">${t.title}</div><button onclick="openStudio('${t.id}','${t.title.replace(/'/g,"\\'")}','${t.video_url}',null)" class="btn-cyan" style="width:100%;">🎙️ Doubler</button></div>`).join('') || '<p style="color:#94a3b8; font-size:12px; grid-column:span 2;">Aucune bande rythmo ici.</p>'}</div>`;
}

function openStudio(tid, title, url, pid) {
  if (!currentUser) return openAuth();
  selectedTemplate = tid; parentDub = pid; recordedBlob = null;
  document.getElementById('studioTitle').innerText = title;
  const preview = document.getElementById('studioPreview');
  preview.src = url; preview.controls = true;
  document.getElementById('downloadTemplateBtn').href = url;
  document.getElementById('recordStatus').innerText = "";
  document.getElementById('liveCamPreview').classList.add('hidden');
  document.getElementById('studioModal').classList.remove('hidden');
}

function closeStudio() {
  stopStream();
  document.getElementById('studioPreview').pause();
  document.getElementById('studioModal').classList.add('hidden');
}

function stopStream() {
  if (activeStream) { activeStream.getTracks().forEach(t => t.stop()); activeStream = null; }
}

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const status = document.getElementById('recordStatus');
  const preview = document.getElementById('studioPreview');
  const cam = document.getElementById('liveCamPreview');
  const mode = document.getElementById('dubModeSelect').value;

  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    preview.pause();
    stopStream();
    btn.innerText = "🔄 Recommencer";
    btn.style.background = "#f59e0b";
    return;
  }

  try {
    const needVideo = (mode === 'split_horizontal' || mode === 'overlay');
    activeStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: needVideo ? { facingMode: "user" } : false });
    if (needVideo) { cam.srcObject = activeStream; cam.classList.remove('hidden'); }
    else { cam.classList.add('hidden'); }

    recordedChunks = [];
    mediaRecorder = new MediaRecorder(activeStream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      recordedBlob = new Blob(recordedChunks, { type: needVideo ? 'video/webm' : 'audio/webm' });
      status.innerText = "✅ Prise enregistrée ! Tu peux cliquer sur Publier.";
    };

    preview.currentTime = 0;
    preview.play();
    mediaRecorder.start();
    btn.innerText = "⏹️ Arrêter (En cours...)";
    btn.style.background = "#dc2626";
    status.innerText = "🎙️ Lis la bande rythmo et parle maintenant...";
  } catch (err) {
    alert("Autorise l'accès au micro/caméra dans ton navigateur : " + err.message);
  }
}

async function publishDub() {
  const inputFile = document.getElementById('dubFileInput').files[0];
  const fileToUpload = recordedBlob || inputFile;
  if (!fileToUpload) return alert("Enregistre ta voix en direct ou importe un fichier !");

  const btn = document.getElementById('publishBtn');
  btn.innerText = "Envoi en cours..."; btn.disabled = true;
  const ext = recordedBlob ? 'webm' : inputFile.name.split('.').pop();
  const path = `${currentUser.id}/${Date.now()}.${ext}`;

  const { error: upErr } = await sb.storage.from('videos').upload(path, fileToUpload);
  if (upErr) { btn.disabled = false; btn.innerText = "🚀 Publier sur DubVoice"; return alert(upErr.message); }

  const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(path);
  await sb.from('dubs').insert({
    user_id: currentUser.id,
    template_id: selectedTemplate,
    parent_dub_id: parentDub,
    dub_mode: document.getElementById('dubModeSelect').value,
    video_url: publicUrl,
    caption: document.getElementById('dubCaption').value
  });

  btn.disabled = false; btn.innerText = "🚀 Publier sur DubVoice";
  closeStudio(); showFeed();
}

async function likeDub(id) { if (!currentUser) return openAuth(); await sb.from('likes').upsert({ user_id: currentUser.id, dub_id: id }); alert("❤️ Liké !"); }
async function commentDub(id) { if (!currentUser) return openAuth(); const t = prompt("Commentaire :"); if (t) { await sb.from('comments').insert({ user_id: currentUser.id, dub_id: id, content: t }); alert("💬 Envoyé !"); } }
function shareDub(url) { navigator.clipboard.writeText(url); alert("🔗 Lien copié !"); }

async function showProfile() {
  if (!currentUser) return openAuth();
  const { data: myDubs } = await sb.from('dubs').select('*').eq('user_id', currentUser.id);
  document.getElementById('appView').innerHTML = `<div class="card" style="text-align:center; margin-bottom:12px;"><h2 style="color:#22d3ee; font-size:16px;">@${currentProfile?.username}</h2><p style="font-size:12px; color:#94a3b8;">${(myDubs||[]).length} doublage(s)</p></div><div class="grid-2">${(myDubs||[]).map(d => `<video src="${d.video_url}" controls style="border-radius:10px; aspect-ratio:9/16;"></video>`).join('')}</div>`;
}
function showAdmin() {
  document.getElementById('appView').innerHTML = `<div class="card"><h2 style="color:#c084fc; font-size:15px; margin-bottom:10px;">⚡ Ajouter une Bande Rythmo</h2><input id="tplTitle" type="text" placeholder="Titre de la scène" /><select id="tplCat"><option value="Homme">Homme</option><option value="Femme">Femme</option><option value="Duo">Duo</option></select><input id="tplFile" type="file" accept="video/mp4,video/*" /><button onclick="uploadTemplate()" class="btn-cyan" style="width:100%; background:#9333ea; color:#fff;">Envoyer</button></div>`;
}

async function uploadTemplate() {
  const title = document.getElementById('tplTitle').value, category = document.getElementById('tplCat').value, file = document.getElementById('tplFile').files[0];
  if (!title || !file) return alert("Titre et MP4 requis !");
  const path = `templates/${Date.now()}_${file.name}`;
  const { error } = await sb.storage.from('videos').upload(path, file);
  if (error) return alert(error.message);
  const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(path);
  await sb.from('rythmo_templates').insert({ title, category, video_url: publicUrl });
  alert("✅ Bande rythmo ajoutée !"); showTemplates();
}

init();

    
