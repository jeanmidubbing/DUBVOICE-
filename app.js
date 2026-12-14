const SUPABASE_URL = "https://" + "vnetjmatoszhiiqgqqld.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZuZXRqbWF0b3N6aGlpcWdxcWxkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNTQ1MjIsImV4cCI6MjExMjgzMDUyMn0.dKcBXS9uIohX7qhS_70kEZC_UvrvAuz9O8_ZuSCjAVM";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let currentUser = null, currentProfile = null, currentFilter = 'ALL', selectedTemplate = null, parentDub = null;
let mediaRecorder = null, recordedChunks = [], recordedBlob = null, recordedUrl = null, activeStream = null;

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
  const email = document.getElementById('authEmail').value, password = document.getElementById('authPassword').value;
  const username = document.getElementById('authUsername').value || 'Doubleur_' + Math.floor(Math.random()*9999);
  const { error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
  if (error) return alert(error.message);
  alert("Compte créé !"); location.reload();
}

async function handleLogin() {
  const email = document.getElementById('authEmail').value, password = document.getElementById('authPassword').value;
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
  if (error) { view.innerHTML = `<div class="card" style="color:#f87171; font-size:12px;">Erreur : ${error.message}</div>`; return; }
  if (!dubs || dubs.length === 0) {
    view.innerHTML = `<div class="card" style="text-align:center;"><p style="color:#94a3b8; margin-bottom:12px; font-size:13px;">Aucun doublage publié pour l'instant.</p><button onclick="showTemplates()" class="btn-cyan">🎙️ Choisir une bande rythmo</button></div>`;
    return;
  }
  const dub = dubs[0];
  const { data: author } = await sb.from('profiles').select('username').eq('id', dub.user_id).single();
  view.innerHTML = `<div class="video-box"><video src="${dub.video_url}" controls autoplay loop playsinline></video><div class="overlay-info"><div style="color:#22d3ee; font-weight:700; font-size:13px;">@${author?.username || 'Anonyme'}</div><div style="font-size:12px; margin-top:4px;">${dub.caption || ''}</div></div><div class="side-actions"><button onclick="likeDub('${dub.id}')">❤️<span>${dub.likes_count}</span></button><button onclick="commentDub('${dub.id}')">💬<span>Avis</span></button><button onclick="openStudio(null,'Faire un Duo','${dub.video_url}','${dub.id}')">🎭<span>Duo</span></button><button onclick="shareDub('${dub.video_url}')">🔗<span>Partager</span></button><button onclick="showFeed()" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button></div></div>`;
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
  preview.src = url; preview.controls = true; preview.volume = 0.5;
  document.getElementById('downloadTemplateBtn').href = url;
  document.getElementById('previewMixBtn').classList.add('hidden');
  document.getElementById('mixerPanel').classList.add('hidden');
  document.getElementById('liveCamPreview').classList.add('hidden');
  document.getElementById('recordBtn').innerText = "🔴 Enregistrer en plein écran";
  document.getElementById('recordBtn').style.background = "#ef4444";
  document.getElementById('studioModal').classList.remove('hidden');
}

function closeStudio() {
  stopStream();
  document.getElementById('studioPreview').pause();
  document.getElementById('recordedAudioPlayer').pause();
  document.getElementById('studioModal').classList.add('hidden');
}

function stopStream() {
  if (activeStream) { activeStream.getTracks().forEach(t => t.stop()); activeStream = null; }
}

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const preview = document.getElementById('studioPreview');
  const cam = document.getElementById('liveCamPreview');
  const mode = document.getElementById('dubModeSelect').value;

  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    preview.pause();
    stopStream();
    btn.innerText = "🔄 Refaire la prise";
    btn.style.background = "#f59e0b";
    return;
  }

  try {
    document.getElementById('recordedAudioPlayer').pause();
    const needVideo = (mode === 'split_horizontal' || mode === 'overlay');
    activeStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: needVideo ? { facingMode: "user" } : false });
    if (needVideo) { cam.srcObject = activeStream; cam.classList.remove('hidden'); }
    else { cam.classList.add('hidden'); }

    recordedChunks = [];
    mediaRecorder = new MediaRecorder(activeStream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      recordedBlob = new Blob(recordedChunks, { type: needVideo ? 'video/webm' : 'audio/webm' });
      recordedUrl = URL.createObjectURL(recordedBlob);
      document.getElementById('recordedAudioPlayer').src = recordedUrl;
      document.getElementById('previewMixBtn').classList.remove('hidden');
      document.getElementById('mixerPanel').classList.remove('hidden');
      updateVolumes();
    };

    preview.currentTime = 0;
    preview.play();
    mediaRecorder.start();
    btn.innerText = "⏹️ Arrêter la prise";
    btn.style.background = "#dc2626";
  } catch (err) {
    alert("Autorise le micro/caméra : " + err.message);
  }
}

function updateVolumes() {
  const bgVol = parseFloat(document.getElementById('bgVolSlider').value);
  const voiceVol = parseFloat(document.getElementById('voiceVolSlider').value);
  document.getElementById('studioPreview').volume = bgVol;
  document.getElementById('recordedAudioPlayer').volume = voiceVol;
  document.getElementById('bgVolLabel').innerText = Math.round(bgVol * 100) + "%";
  document.getElementById('voiceVolLabel').innerText = Math.round(voiceVol * 100) + "%";
}

function previewMix() {
  const preview = document.getElementById('studioPreview');
  const audio = document.getElementById('recordedAudioPlayer');
  updateVolumes();
  preview.currentTime = 0;
  audio.currentTime = 0;
  preview.play();
  audio.play();
}

async function publishDub() {
  const inputFile = document.getElementById('dubFileInput').files[0];
  const fileToUpload = recordedBlob || inputFile;
  if (!fileToUpload) return alert("Enregistre ta voix ou importe un fichier !");

  const btn = document.getElementById('publishBtn');
  btn.innerText = "Envoi..."; btn.disabled = true;
  const ext = recordedBlob ? 'webm' : inputFile.name.split('.').pop();
  const path = `${currentUser.id}/${Date.now()}.${ext}`;

  const { error: upErr } = await sb.storage.from('videos').upload(path, fileToUpload);
  if (upErr) { btn.disabled = false; btn.innerText = "🚀 Publier"; return alert(upErr.message); }

  const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(path);
  await sb.from('dubs').insert({
    user_id: currentUser.id,
    template_id: selectedTemplate,
    parent_dub_id: parentDub,
    dub_mode: document.getElementById('dubModeSelect').value,
    video_url: publicUrl,
    caption: document.getElementById('dubCaption').value
  });

  btn.disabled = false; btn.innerText = "🚀 Publier";
  closeStudio(); showFeed();
}

async function toggleLike(dubId, btn) {
  // 1. Si l'utilisateur n'est pas connecté, on ouvre la fenêtre de connexion
  if (!currentUser) return openAuth();

  // 2. On récupère le chiffre actuel écrit à côté du cœur dans le bouton
  const countSpan = btn.querySelector('span');
  let count = parseInt(countSpan.innerText) || 0;

  // 3. On demande à Supabase si cet utilisateur a déjà liké cette vidéo
  const { data: existing, error } = await sb
    .from('likes')
    .select('id')
    .eq('user_id', currentUser.id)
    .eq('dub_id', dubId)
    .maybeSingle();

  if (error) {
    console.error("Erreur vérification like :", error.message);
    return;
  }

  // 4. Si le like existe déjà -> on le supprime (Unlike)
  if (existing) {
    const { error: delError } = await sb
      .from('likes')
      .delete()
      .eq('id', existing.id);

    if (!delError) {
      countSpan.innerText = Math.max(0, count - 1); // On baisse le compteur de 1
      btn.style.color = '#ffffff'; // Le cœur redevient blanc
    }
  } 
  // 5. Sinon -> on ajoute le like dans Supabase
  else {
    const { error: insError } = await sb
      .from('likes')
      .insert({ user_id: currentUser.id, dub_id: dubId });

    if (!insError) {
      countSpan.innerText = count + 1; // On augmente le compteur de 1
      btn.style.color = '#ef4444'; // Le cœur devient rouge
    }
  }
}

function shareDub(url) { navigator.clipboard.writeText(url); alert("🔗 Lien copié !"); }

 async function showProfile() {
  if (!currentUser) return openAuth();
  
  const { data: myDubs, error } = await sb
    .from('dubs')
    .select('*')
    .eq('user_id', currentUser.id)
    .order('created_at', { ascending: false });

  if (error) {
    document.getElementById('appView').innerHTML = `<div class="card" style="color:#f87171;">Erreur : ${error.message}</div>`;
    return;
  }

  const dubIds = (myDubs || []).map(d => d.id);
  let likesList = [], commentsList = [];
  if (dubIds.length > 0) {
    const { data: l } = await sb.from('likes').select('dub_id').in('dub_id', dubIds);
    const { data: c } = await sb.from('comments').select('dub_id').in('dub_id', dubIds);
    likesList = l || [];
    commentsList = c || [];
  }

  document.getElementById('appView').innerHTML = `
    <div class="card" style="text-align:center; margin-bottom:12px;">
      <h2 style="color:#22d3ee; font-size:16px;">@${currentProfile?.username}</h2>
      <p style="font-size:12px; color:#94a3b8; margin-bottom:10px;">${(myDubs||[]).length} doublage(s)</p>
      <input type="file" id="profileVideoInput" accept="video/mp4,video/quicktime,video/webm,video/*" class="hidden" onchange="uploadProfileVideo(this)" />
      <button id="profileUploadBtn" onclick="document.getElementById('profileVideoInput').click()" class="btn-cyan" style="width:100%;">
        📲 Importer une vidéo depuis mon téléphone
      </button>
    </div>
    <div class="grid-2">
      ${(myDubs||[]).map(d => {
        const nbLikes = likesList.filter(x => x.dub_id === d.id).length;
        const nbComments = commentsList.filter(x => x.dub_id === d.id).length;
        return `
          <div style="position:relative; background:#0f172a; border-radius:10px; overflow:hidden; padding-bottom:6px;">
            <video src="${d.video_url}" controls playsinline style="aspect-ratio:9/16; background:#000; width:100%; display:block;"></video>
            <button onclick="deleteDub('${d.id}', '${d.video_url}')" style="position:absolute; top:6px; right:6px; background:rgba(239,68,68,0.9); color:#fff; border:none; border-radius:50%; width:28px; height:28px; font-size:14px; cursor:pointer;">🗑️</button>
            <div style="display:flex; justify-content:space-around; align-items:center; padding-top:6px;">
              <button onclick="toggleLike('${d.id}', this)" style="background:none; border:none; color:#fff; font-size:13px; cursor:pointer;">
                ❤️ <span>${nbLikes}</span>
              </button>
              <button onclick="commentDub('${d.id}')" style="background:none; border:none; color:#22d3ee; font-size:13px; cursor:pointer;">
                💬 <span>${nbComments}</span>
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

  `;
}


async function deleteDub(dubId, videoUrl) {
  if (!confirm("Supprimer définitivement cette vidéo ?")) return;

  try {
    const { error: dbErr } = await sb.from('dubs').delete().eq('id', dubId);
    if (dbErr) throw dbErr;

    const filePath = videoUrl.split('/videos/')[1];
    if (filePath) {
      await sb.storage.from('videos').remove([decodeURIComponent(filePath)]);
    }

    alert("🗑️ Vidéo supprimée !");
    showProfile();
  } catch (err) {
    alert("❌ Erreur lors de la suppression : " + err.message);
  }
}

async function uploadProfileVideo(input) {
  const file = input.files[0];
  if (!file || !currentUser) return;

  if (file.size > 50 * 1024 * 1024) {
    alert("❌ La vidéo est trop lourde (50 Mo maximum).");
    input.value = "";
    return;
  }

  const caption = prompt("Ajoute une légende ou un titre à ta vidéo :") || "";
  const btn = document.getElementById('profileUploadBtn');
  btn.disabled = true;
  btn.innerText = "⏳ Envoi en cours...";

  try {
    const ext = file.name.split('.').pop();
    const path = `${currentUser.id}/${Date.now()}.${ext}`;

    const { error: upErr } = await sb.storage.from('videos').upload(path, file);
    if (upErr) throw upErr;

    const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(path);

    const { error: dbErr } = await sb.from('dubs').insert({
      user_id: currentUser.id,
      dub_mode: 'external_upload',
      video_url: publicUrl,
      caption: caption
    });
    if (dbErr) throw dbErr;

    alert("✅ Vidéo publiée sur ton profil !");
    showProfile();
  } catch (err) {
    alert("❌ Erreur : " + err.message);
    btn.disabled = false;
    btn.innerText = "📲 Importer une vidéo depuis mon téléphone";
  }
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
function showSearch() {
  document.getElementById('appView').innerHTML = `
    <div class="card" style="margin-bottom:12px;">
      <h2 style="color:#22d3ee; font-size:15px; margin-bottom:10px;">🔍 Rechercher un doubleur</h2>
      <div style="display:flex; gap:6px;">
        <input id="searchInput" type="text" placeholder="Tape un pseudo (ex: Jeanmi)..." oninput="searchUsers()" style="margin-bottom:0;" />
      </div>
    </div>
    <div id="searchResults"></div>
  `;
}

async function searchUsers() {
  const q = document.getElementById('searchInput').value.trim();
  const box = document.getElementById('searchResults');
  if (!q) { box.innerHTML = ''; return; }
  const { data: users } = await sb.from('profiles').select('*').ilike('username', `%${q}%`).limit(15);
  box.innerHTML = (users || []).map(u => `
    <div onclick="viewPublicProfile('${u.id}', '${u.username.replace(/'/g, "\\'")}')" class="card" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; cursor:pointer;">
      <span style="color:#22d3ee; font-weight:bold; font-size:14px;">@${u.username}</span>
      <span style="font-size:11px; color:#94a3b8;">Voir ses doublages →</span>
    </div>
  `).join('') || '<p style="text-align:center; color:#94a3b8; font-size:12px;">Aucun utilisateur trouvé.</p>';
}

async function viewPublicProfile(userId, username) {
  const view = document.getElementById('appView');
  view.innerHTML = `<p style="text-align:center; color:#22d3ee; font-size:13px;">Chargement du profil de @${username}...</p>`;
  const { data: userDubs } = await sb.from('dubs').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  view.innerHTML = `
    <div class="card" style="text-align:center; margin-bottom:12px;">
      <button onclick="showSearch()" style="float:left; background:none; border:none; color:#94a3b8; font-size:12px;">← Retour</button>
      <h2 style="color:#22d3ee; font-size:16px;">@${username}</h2>
      <p style="font-size:12px; color:#94a3b8; margin-top:4px;">${(userDubs || []).length} doublage(s) publié(s)</p>
    </div>
    <div class="grid-2">
      ${(userDubs || []).map(d => `<video src="${d.video_url}" controls playsinline style="border-radius:10px; aspect-ratio:9/16; background:#000;"></video>`).join('') || '<p style="color:#94a3b8; font-size:12px; grid-column:span 2; text-align:center;">Ce doubleur n\'a pas encore publié de vidéo.</p>'}
    </div>
  `;
}
let activeCommentDubId = null;

async function commentDub(dubId) {
  activeCommentDubId = dubId;
  document.getElementById('commentsModal').classList.remove('hidden');
  const list = document.getElementById('commentsList');
  list.innerHTML = '<p style="text-align:center; color:#94a3b8; font-size:12px;">Chargement des avis...</p>';

  const { data: comments } = await sb
    .from('comments')
    .select('id, content, created_at, profiles(username)')
    .eq('dub_id', dubId)
    .order('created_at', { ascending: true });

  list.innerHTML = (comments || []).map(c => `
    <div style="background:rgba(255,255,255,0.05); padding:8px 10px; border-radius:10px;">
      <div style="color:#22d3ee; font-weight:bold; font-size:11px; margin-bottom:2px;">@${c.profiles?.username || 'Membre'}</div>
      <div style="font-size:12px; color:#e2e8f0;">${c.content}</div>
    </div>
  `).join('') || '<p style="text-align:center; color:#94a3b8; font-size:12px;">Aucun commentaire pour l\'instant. Sois le premier !</p>';
}

function closeComments() {
  document.getElementById('commentsModal').classList.add('hidden');
  activeCommentDubId = null;
}

async function submitComment() {
  if (!currentUser) return openAuth();
  const input = document.getElementById('newCommentInput');
  const txt = input.value.trim();
  if (!txt || !activeCommentDubId) return;

  input.value = '';
  const { error } = await sb.from('comments').insert({
    user_id: currentUser.id,
    dub_id: activeCommentDubId,
    content: txt
  });
  if (error) return alert(error.message);
  commentDub(activeCommentDubId);
}
async function showFeed() {
  const view = document.getElementById('appView');
  const { data: dubs, error } = await sb.rpc('get_random_dubs', { limit_count: 15 });
  if (error) { view.innerHTML = `<div class="card" style="color:#f87171; font-size:12px;">Erreur : ${error.message}</div>`; return; }
  if (!dubs || dubs.length === 0) {
    view.innerHTML = `<div class="card" style="text-align:center;"><p style="color:#94a3b8; margin-bottom:12px; font-size:13px;">Aucun doublage publié pour l'instant.</p><button onclick="showTemplates()" class="btn-cyan">🎙️ Choisir une bande rythmo</button></div>`;
    return;
  }
  const dub = dubs[0];
  const { data: author } = await sb.from('profiles').select('username').eq('id', dub.user_id).single();
  const safeName = (author?.username || 'Anonyme').replace(/'/g, "\\'");

  let parentTag = '';
  if (dub.parent_dub_id) {
    const { data: pDub } = await sb.from('dubs').select('user_id').eq('id', dub.parent_dub_id).single();
    if (pDub) {
      const { data: pAuthor } = await sb.from('profiles').select('username').eq('id', pDub.user_id).single();
      if (pAuthor) {
        const safeParent = pAuthor.username.replace(/'/g, "\\'");
        parentTag = `<div onclick="viewPublicProfile('${pDub.user_id}', '${safeParent}')" style="color:#c084fc; font-size:11px; cursor:pointer; text-decoration:underline;">🤝 Duo avec @${pAuthor.username}</div>`;
      }
    }
  }

  view.innerHTML = `
    <div class="video-box">
      <video src="${dub.video_url}" controls autoplay loop playsinline></video>
      <div class="overlay-info">
        <div onclick="viewPublicProfile('${dub.user_id}', '${safeName}')" style="color:#22d3ee; font-weight:700; font-size:14px; cursor:pointer; display:inline-block;">@${author?.username || 'Anonyme'} ↗</div>
        ${parentTag}
        <div style="font-size:12px; margin-top:4px;">${dub.caption || ''}</div>
      </div>
      <div class="side-actions">
        <button onclick="likeDub('${dub.id}')">❤️<span>${dub.likes_count}</span></button>
        <button onclick="commentDub('${dub.id}')">💬<span>Avis</span></button>
        <button onclick="openStudio(null,'Faire un Duo','${dub.video_url}','${dub.id}')">🎭<span>Duo</span></button>
        <button onclick="shareDub('${dub.video_url}')">🔗<span>Partager</span></button>
        <button onclick="showFeed()" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button>
      </div>
    </div>`;
}
async function downloadVideoFile(url, authorName) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `DubVoice_${authorName || 'scene'}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
  } catch (e) {
    window.open(url, '_blank');
  }
}

async function showFeed() {
  const view = document.getElementById('appView');
  view.innerHTML = `<p style="text-align:center; color:#22d3ee; padding-top:30vh; font-size:13px;">Chargement des doublages...</p>`;

  const { data: dubs, error } = await sb.rpc('get_random_dubs', { limit_count: 15 });
  if (error) {
    view.innerHTML = `<div class="card" style="color:#f87171; font-size:12px;">Erreur : ${error.message}</div>`;
    return;
  }
  if (!dubs || dubs.length === 0) {
    view.innerHTML = `<div class="card" style="text-align:center;"><p style="color:#94a3b8; margin-bottom:12px; font-size:13px;">Aucun doublage publié pour l'instant.</p><button onclick="showTemplates()" class="btn-cyan">🎙️ Choisir une bande rythmo</button></div>`;
    return;
  }

  // Récupération de tous les pseudos (auteurs + créateurs des duos)
  const allUserIds = [...new Set(dubs.map(d => d.user_id))];
  const { data: profiles } = await sb.from('profiles').select('id, username').in('id', allUserIds);
  const userMap = Object.fromEntries((profiles || []).map(p => [p.id, p.username]));

  view.innerHTML = `
    <div id="randomScrollFeed" style="height: calc(100vh - 140px); overflow-y: scroll; scroll-snap-type: y mandatory; border-radius: 14px; background: #000;">
      ${dubs.map(dub => {
        const username = userMap[dub.user_id] || 'Anonyme';
        const safeName = username.replace(/'/g, "\\'");

        return `
          <div class="video-box" style="height: 100%; width: 100%; scroll-snap-align: start; scroll-snap-stop: always; position: relative; margin-bottom: 0;">
            
            <video src="${dub.video_url}" loop playsinline onclick="this.paused ? this.play() : this.pause()" style="width:100%; height:100%; object-fit:cover;"></video>
            
            <div class="overlay-info">
              <div onclick="viewPublicProfile('${dub.user_id}', '${safeName}')" style="color:#22d3ee; font-weight:700; font-size:13px; cursor:pointer;">@${username}</div>
              ${dub.parent_dub_id ? `<div style="color:#c084fc; font-size:11px; margin-top:2px;">🤝 En Duo</div>` : ''}
              <div style="font-size:12px; margin-top:4px;">${dub.caption || ''}</div>
            </div>

            <div class="side-actions">
              <button onclick="toggleLike('${dub.id}', this)">❤️<span>${dub.likes_count || 0}</span></button>
              <button onclick="commentDub('${dub.id}')">💬<span>Avis</span></button>
              <button onclick="openStudio(null,'Faire un Duo','${dub.video_url}','${dub.id}')">🎭<span>Duo</span></button>
              <button onclick="downloadDub('${dub.video_url}', '${safeName}')">⬇️<span>Sauver</span></button>
              <button onclick="shareDub('${dub.video_url}')">🔗<span>Partager</span></button>
              <button onclick="showFeed()" title="Re-mélanger" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button>
            </div>

          </div>
        `;
      }).join('')}
    </div>
  `;

  // Lecture et pause automatiques au scroll
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.play().catch(() => {});
      } else {
        entry.target.pause();
        entry.target.currentTime = 0;
      }
    });
  }, { threshold: 0.6 });

  document.querySelectorAll('#randomScrollFeed video').forEach(v => observer.observe(v));
}

init();

