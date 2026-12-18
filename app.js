const SUPABASE_URL = "https://" + "vnetjmatoszhiiqgqqld.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZuZXRqbWF0b3N6aGlpcWdxcWxkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNTQ1MjIsImV4cCI6MjExMjgzMDUyMn0.dKcBXS9uIohX7qhS_70kEZC_UvrvAuz9O8_ZuSCjAVM";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let currentUser = null, currentProfile = null, currentFilter = 'ALL', selectedTemplate = null, parentDub = null;
let mediaRecorder = null, recordedChunks = [], recordedBlob = null, recordedUrl = null, activeStream = null;
let activeCommentDubId = null;

async function init() {
  try {
    const { data, error } = await sb.auth.getUser();
    if (error && error.message !== "Auth session missing!") throw error;
        if (data?.user) {
      currentUser = data.user;
      const { data: prof } = await sb.from('profiles').select('*').eq('id', currentUser.id).single();
      if (prof?.is_banned) {
        await sb.auth.signOut();
        alert("⛔ Ton compte a été suspendu pour non-respect des règles.");
        return location.reload();
      }
      currentProfile = prof;
      document.getElementById('authBtn').innerText = '@' + (prof?.username || 'Membre');
      if (prof?.is_admin) document.getElementById('adminNavBtn').classList.remove('hidden');
    }

    showFeed();
  } catch (err) {
    document.getElementById('appView').innerHTML = '<div class="card" style="color:#f87171; font-size:12px;">Erreur : ' + err.message + '</div>';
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
  view.innerHTML = '<p style="text-align:center; color:#22d3ee; padding-top:30vh; font-size:13px;">Chargement du flux...</p>';

  const { data: dubs } = await sb.from('dubs').select('*').limit(40);
  const { data: allLikes } = await sb.from('likes').select('dub_id');

  let tplQuery = sb.from('rythmo_templates').select('*');
  if (currentFilter !== 'ALL') tplQuery = tplQuery.eq('category', currentFilter);
  const { data: templates } = await tplQuery;

  let feedItems = [];
  (dubs || []).forEach(d => feedItems.push({ ...d, itemType: 'dub' }));
  (templates || []).forEach(t => feedItems.push({ ...t, itemType: 'template' }));

  if (feedItems.length === 0) {
    view.innerHTML = '<div class="card" style="text-align:center;"><p style="color:#94a3b8; margin-bottom:12px; font-size:13px;">Aucune vidéo disponible.</p><button onclick="showTemplates()" class="btn-cyan">🎙️ Choisir une bande rythmo</button></div>';
    return;
  }

  for (let i = feedItems.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [feedItems[i], feedItems[j]] = [feedItems[j], feedItems[i]];
  }

  const userIds = [...new Set((dubs || []).map(d => d.user_id))];
  let userMap = {};
  if (userIds.length > 0) {
    const { data: profiles } = await sb.from('profiles').select('id, username').in('id', userIds);
    userMap = Object.fromEntries((profiles || []).map(p => [p.id, p.username]));
  }
    // Star de la semaine (badge tout en haut du flux)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: weekLikes } = await sb.from('likes').select('dub_id').gte('created_at', sevenDaysAgo);
  let oldBadge = document.getElementById('starBanner');
  if (oldBadge) oldBadge.remove();
  if (weekLikes && weekLikes.length > 0 && dubs) {
    const owners = Object.fromEntries(dubs.map(d => [d.id, d.user_id]));
    const scores = {};
    weekLikes.forEach(l => {
      const uid = owners[l.dub_id];
      if (uid) scores[uid] = (scores[uid] || 0) + 1;
    });
    let topId = null, topScore = 0;
    for (const [uid, sc] of Object.entries(scores)) {
      if (sc > topScore) { topScore = sc; topId = uid; }
    }
    if (topId) {
      view.insertAdjacentHTML('beforebegin', '<div id="starBanner" style="background:linear-gradient(90deg,#f59e0b,#d97706); color:#000; text-align:center; padding:6px; border-radius:8px; font-size:12px; font-weight:bold; margin-bottom:6px;">👑 Star de la semaine : @' + (userMap[topId] || 'Membre') + ' (' + topScore + ' ❤️)</div>');
    }
  }


  let html = '<div id="randomScrollFeed" style="height: calc(100vh - 140px); overflow-y: scroll; scroll-snap-type: y mandatory; border-radius: 14px; background: #000;">';

  feedItems.forEach(item => {
    html += '<div class="video-box" style="height: 100%; width: 100%; scroll-snap-align: start; scroll-snap-stop: always; position: relative; margin-bottom: 0;">';
    html += '<video src="' + item.video_url + '" loop playsinline onclick="this.paused ? this.play() : this.pause()" style="width:100%; height:100%; object-fit:cover;"></video>';

    if (item.itemType === 'dub') {
      const username = userMap[item.user_id] || 'Anonyme';
      const safeName = username.replace(/'/g, "\\'");
      const nbLikes = (allLikes || []).filter(l => l.dub_id === item.id).length;

      html += '<div class="overlay-info">';
      html += '<div onclick="viewPublicProfile(\'' + item.user_id + '\', \'' + safeName + '\')" style="color:#22d3ee; font-weight:700; font-size:13px; cursor:pointer;">@' + username + '</div>';
      if (item.parent_dub_id) html += '<div style="color:#c084fc; font-size:11px; margin-top:2px;">🤝 En Duo</div>';
      html += '<div style="font-size:12px; margin-top:4px;">' + (item.caption || '') + '</div>';
      html += '</div>';

      html += '<div class="side-actions">';
      html += '<button onclick="toggleLike(\'' + item.id + '\', this)">❤️<span>' + nbLikes + '</span></button>';
      html += '<button onclick="commentDub(\'' + item.id + '\')">💬<span>Avis</span></button>';
      html += '<button onclick="openStudio(null,\'Faire un Duo\',\'' + item.video_url + '\',\'' + item.id + '\')">🎭<span>Duo</span></button>';
      html += '<button onclick="shareDub(\'' + item.video_url + '\')">🔗<span>Partager</span></button>';
      html += '<button onclick="showFeed()" title="Re-mélanger" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button>';
      html += '</div>';
    } else {
      const safeTitle = (item.title || 'Scène').replace(/'/g, "\\'");
      html += '<div class="overlay-info">';
      html += '<div style="color:#c084fc; font-weight:700; font-size:12px;">🎬 Bande Rythmo • ' + (item.category || '') + '</div>';
      html += '<div style="font-size:13px; font-weight:bold; margin-top:4px;">' + (item.title || '') + '</div>';
      html += '</div>';

      html += '<div class="side-actions">';
      html += '<button onclick="openStudio(\'' + item.id + '\',\'' + safeTitle + '\',\'' + item.video_url + '\',null)" style="background:#06b6d4; color:#000; border-radius:12px; padding:6px 8px; font-size:16px;">🎙️<span style="color:#000; font-weight:bold;">Doubler</span></button>';
      html += '<button onclick="shareDub(\'' + item.video_url + '\')">🔗<span>Partager</span></button>';
      html += '<button onclick="showFeed()" title="Re-mélanger" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button>';
      html += '</div>';
    }

    html += '</div>';
  });

  html += '</div>';
  view.innerHTML = html;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.play().catch(() => {});
      else { entry.target.pause(); entry.target.currentTime = 0; }
    });
  }, { threshold: 0.6 });

  document.querySelectorAll('#randomScrollFeed video').forEach(v => observer.observe(v));
}
async function showTemplates() {
  const view = document.getElementById('appView');
  let query = sb.from('rythmo_templates').select('*').order('created_at', { ascending: false });
  if (currentFilter !== 'ALL') query = query.eq('category', currentFilter);
  const { data: templates } = await query;

  let html = '<h2 style="color:#22d3ee; font-size:15px; margin-bottom:10px;">Bandes Rythmo (' + currentFilter + ')</h2><div class="grid-2">';
  if (templates && templates.length > 0) {
    templates.forEach(t => {
      html += '<div class="card" style="display:flex; flex-direction:column; justify-content:space-between;">';
      html += '<span style="font-size:10px; color:#c084fc;">' + t.category + '</span>';
      html += '<div style="font-size:12px; font-weight:bold; margin:6px 0;">' + t.title + '</div>';
      html += '<button onclick="openStudio(\'' + t.id + '\',\'' + t.title.replace(/'/g, "\\'") + '\',\'' + t.video_url + '\',null)" class="btn-cyan" style="width:100%;">🎙️ Doubler</button>';
      html += '</div>';
    });
  } else {
    html += '<p style="color:#94a3b8; font-size:12px; grid-column:span 2;">Aucune bande rythmo ici.</p>';
  }
  html += '</div>';
  view.innerHTML = html;
}

function openStudio(tid, title, url, pid) {
  if (!currentUser) return openAuth();
  selectedTemplate = tid; parentDub = pid; recordedBlob = null;
  document.getElementById('studioTitle').innerText = title;
  const preview = document.getElementById('studioPreview');
  preview.crossOrigin = "anonymous";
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

let renderAnimId = null;
let audioCtx = null;

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const preview = document.getElementById('studioPreview');
  const cam = document.getElementById('liveCamPreview');
  const mode = document.getElementById('dubModeSelect').value;

  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    preview.pause();
    if (renderAnimId) cancelAnimationFrame(renderAnimId);
    stopStream();
    btn.innerText = "🔄 Refaire la prise";
    btn.style.background = "#f59e0b";
    return;
  }

  try {
    document.getElementById('recordedAudioPlayer').pause();
        // Décompte visuel 3 - 2 - 1 sur le bouton
    btn.disabled = true;
    btn.style.background = "#8b5cf6";
    for (let c = 3; c > 0; c--) {
      btn.innerText = "⏳ Prêt ? " + c + "...";
      await new Promise(r => setTimeout(r, 1000));
    }
    btn.disabled = false;
    
    const needVideo = (mode === 'split_horizontal' || mode === 'overlay');
    
    activeStream = await navigator.mediaDevices.getUserMedia({ 
      audio: true, 
      video: needVideo ? { facingMode: "user" } : false 
    });

    if (needVideo) { 
      cam.srcObject = activeStream; 
      cam.muted = true;
      cam.play();
      cam.classList.remove('hidden'); 
    } else { 
      cam.classList.add('hidden'); 
    }

    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    
    const dest = audioCtx.createMediaStreamDestination();
    const micSource = audioCtx.createMediaStreamSource(activeStream);
    micSource.connect(dest);

    const videoStream = preview.captureStream ? preview.captureStream() : preview.mozCaptureStream();
    if (videoStream && videoStream.getAudioTracks().length > 0) {
      const videoAudioSource = audioCtx.createMediaStreamSource(videoStream);
      const videoGain = audioCtx.createGain();
      videoGain.gain.value = preview.volume; 
      videoAudioSource.connect(videoGain);
      videoGain.connect(dest);
    }

    const canvas = document.createElement('canvas');
    canvas.width = preview.videoWidth || 720;
    canvas.height = preview.videoHeight || 1280;
    const ctx = canvas.getContext('2d');

    function drawFrame() {
      if (mode === 'split_horizontal' && needVideo) {
        ctx.drawImage(preview, 0, 0, canvas.width, canvas.height / 2);
        ctx.drawImage(cam, 0, canvas.height / 2, canvas.width, canvas.height / 2);
      } else {
        ctx.drawImage(preview, 0, 0, canvas.width, canvas.height);
        if (needVideo && cam.readyState >= 2) {
          const w = canvas.width * 0.30;
          const h = (cam.videoHeight / cam.videoWidth) * w || w * 1.33;
          ctx.drawImage(cam, canvas.width - w - 20, canvas.height - h - 20, w, h);
        }
      }
      renderAnimId = requestAnimationFrame(drawFrame);
    }

    const canvasStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks()
    ]);

    recordedChunks = [];
    mediaRecorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm' });
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      recordedBlob = new Blob(recordedChunks, { type: 'video/webm' });
      recordedUrl = URL.createObjectURL(recordedBlob);
      document.getElementById('recordedAudioPlayer').src = recordedUrl;
      document.getElementById('previewMixBtn').classList.remove('hidden');
      document.getElementById('mixerPanel').classList.remove('hidden');
      updateVolumes();
    };

    preview.currentTime = 0;
    await preview.play();
    drawFrame();
    mediaRecorder.start();

    btn.innerText = "⏹️ Arrêter la prise";
    btn.style.background = "#dc2626";
  } catch (err) {
    alert("Erreur studio : " + err.message);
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
  const path = currentUser.id + '/' + Date.now() + '.' + ext;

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
  if (!currentUser) return openAuth();

  const countSpan = btn.querySelector('span');
  let count = parseInt(countSpan.innerText) || 0;

  const { data: existing, error } = await sb
    .from('likes')
    .select('user_id')
    .eq('user_id', currentUser.id)
    .eq('dub_id', dubId)
    .maybeSingle();

  if (error) {
    alert("Erreur Supabase : " + error.message);
    return;
  }

  if (existing) {
    const { error: delError } = await sb
      .from('likes')
      .delete()
      .eq('user_id', currentUser.id)
      .eq('dub_id', dubId);

    if (delError) return alert("Erreur suppression : " + delError.message);
    countSpan.innerText = Math.max(0, count - 1);
    btn.style.color = '#ffffff';
  } else {
    const { error: insError } = await sb
      .from('likes')
      .insert({ user_id: currentUser.id, dub_id: dubId });

    if (insError) return alert("Erreur ajout : " + insError.message);
    countSpan.innerText = count + 1;
    btn.style.color = '#ef4444';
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
    document.getElementById('appView').innerHTML = '<div class="card" style="color:#f87171;">Erreur : ' + error.message + '</div>';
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
    // Notifications personnelles (likes, avis sur ses vidéos et réponses @pseudo)
  let notifHtml = '';
  const myTag = currentProfile?.username ? '@' + currentProfile.username : null;
  const rLikes = dubIds.length > 0 ? ((await sb.from('likes').select('user_id, dub_id, created_at').in('dub_id', dubIds).neq('user_id', currentUser.id).order('created_at', { ascending: false }).limit(5)).data || new Array()) : new Array();
  const rComs = dubIds.length > 0 ? ((await sb.from('comments').select('id, user_id, dub_id, content, created_at').in('dub_id', dubIds).neq('user_id', currentUser.id).order('created_at', { ascending: false }).limit(5)).data || new Array()) : new Array();
  const rReplies = myTag ? ((await sb.from('comments').select('id, user_id, dub_id, content, created_at').ilike('content', '%' + myTag + '%').neq('user_id', currentUser.id).order('created_at', { ascending: false }).limit(5)).data || new Array()) : new Array();

  const actorIds = Array.from(new Set(rLikes.map(x => x.user_id).concat(rComs.map(x => x.user_id)).concat(rReplies.map(x => x.user_id))));
  if (actorIds.length > 0) {
    const { data: actors } = await sb.from('profiles').select('id, username').in('id', actorIds);
    const actorMap = Object.fromEntries((actors || new Array()).map(a => [a.id, a.username]));
    const dubTitleMap = Object.fromEntries((myDubs || new Array()).map(d => [d.id, d.caption || 'ta vidéo']));
    const seenComIds = new Set();
    const replyNotifs = rReplies.map(r => { seenComIds.add(r.id); return { time: r.created_at || '', text: '↩️ <b>@' + (actorMap[r.user_id] || 'Un membre') + '</b> t\'a répondu : "' + r.content + '"' }; });
    const comNotifs = rComs.filter(c => !seenComIds.has(c.id)).map(c => ({ time: c.created_at || '', text: '💬 <b>@' + (actorMap[c.user_id] || 'Un membre') + '</b> sur <i>"' + dubTitleMap[c.dub_id] + '"</i> : "' + c.content + '"' }));
    const likeNotifs = rLikes.map(l => ({ time: l.created_at || '', text: '❤️ <b>@' + (actorMap[l.user_id] || 'Un membre') + '</b> a aimé <i>"' + dubTitleMap[l.dub_id] + '"</i>' }));

    const allNotifs = replyNotifs.concat(comNotifs).concat(likeNotifs).sort((a, b) => (b.time > a.time ? 1 : -1)).slice(0, 6);
    if (allNotifs.length > 0) {
      notifHtml += '<div class="card" style="margin-bottom:12px; border:1px solid #22d3ee; text-align:left;">';
      notifHtml += '<h3 style="color:#22d3ee; font-size:13px; margin-bottom:6px;">🔔 Tes dernières interactions</h3>';
      notifHtml += allNotifs.map(n => '<div style="font-size:12px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.06);">' + n.text + '</div>').join('');
      notifHtml += '</div>';
    }
  }

  
    let html = notifHtml + '<div class="card" style="text-align:center; margin-bottom:12px;">';
   
  
  html += '<h2 style="color:#22d3ee; font-size:16px;">@' + (currentProfile?.username || '') + '</h2>';
  html += '<p style="font-size:12px; color:#94a3b8; margin-bottom:10px;">' + (myDubs || []).length + ' doublage(s)</p>';
  html += '<input type="file" id="profileVideoInput" accept="video/mp4,video/quicktime,video/webm,video/*" class="hidden" onchange="uploadProfileVideo(this)" />';
  html += '<button id="profileUploadBtn" onclick="document.getElementById(\'profileVideoInput\').click()" class="btn-cyan" style="width:100%;">📲 Importer une vidéo depuis mon téléphone</button>';
  html += '</div><div class="grid-2">';

  (myDubs || []).forEach(d => {
    const nbLikes = likesList.filter(x => x.dub_id === d.id).length;
    const nbComments = commentsList.filter(x => x.dub_id === d.id).length;
    html += '<div style="position:relative; background:#0f172a; border-radius:10px; overflow:hidden; padding-bottom:6px;">';
    html += '<video src="' + d.video_url + '" controls playsinline style="aspect-ratio:9/16; background:#000; width:100%; display:block;"></video>';
    html += '<button onclick="deleteDub(\'' + d.id + '\', \'' + d.video_url + '\')" style="position:absolute; top:6px; right:6px; background:rgba(239,68,68,0.9); color:#fff; border:none; border-radius:50%; width:28px; height:28px; font-size:14px; cursor:pointer;">🗑️</button>';
    html += '<div style="display:flex; justify-content:space-around; align-items:center; padding-top:6px;">';
    html += '<button onclick="toggleLike(\'' + d.id + '\', this)" style="background:none; border:none; color:#fff; font-size:13px; cursor:pointer;">❤️ <span>' + nbLikes + '</span></button>';
    html += '<button onclick="commentDub(\'' + d.id + '\')" style="background:none; border:none; color:#22d3ee; font-size:13px; cursor:pointer;">💬 <span>' + nbComments + '</span></button>';
    html += '</div></div>';
  });

  html += '</div>';
  document.getElementById('appView').innerHTML = html;
}

async function deleteDub(dubId, videoUrl) {
  if (!confirm("Supprimer définitivement cette vidéo ?")) return;
  try {
    const { error: dbErr } = await sb.from('dubs').delete().eq('id', dubId);
    if (dbErr) throw dbErr;
    const filePath = videoUrl.split('/videos/')[1];
    if (filePath) await sb.storage.from('videos').remove([decodeURIComponent(filePath)]);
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
  btn.disabled = true; btn.innerText = "⏳ Envoi en cours...";
  try {
    const ext = file.name.split('.').pop();
    const path = currentUser.id + '/' + Date.now() + '.' + ext;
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
    btn.disabled = false; btn.innerText = "📲 Importer une vidéo depuis mon téléphone";
  }
}
async function showAdmin() {
  const view = document.getElementById('appView');
  view.innerHTML = '<p style="text-align:center; color:#c084fc;">Chargement des statistiques...</p>';

  const { data: allProfiles } = await sb.from('profiles').select('id, username, is_banned');
  const { count: totalDubs } = await sb.from('dubs').select('*', { count: 'exact', head: true });
  const { data: recentLikes } = await sb.from('likes').select('user_id, dub_id');

  const userMap = Object.fromEntries((allProfiles || []).map(p => [p.id, p.username]));

  const likedDubIds = [...new Set((recentLikes || []).map(l => l.dub_id))];
  let dubMap = {};
  if (likedDubIds.length > 0) {
    const { data: likedDubs } = await sb.from('dubs').select('id, caption').in('id', likedDubIds);
    dubMap = Object.fromEntries((likedDubs || []).map(d => [d.id, d.caption || 'Sans titre']));
  }

  let html = '<div class="card" style="margin-bottom:12px;">';
  html += '<h2 style="color:#c084fc; font-size:15px; margin-bottom:10px;">📊 Statistiques DubVoice</h2>';
  html += '<div style="display:flex; justify-content:space-around; text-align:center;">';
  html += '<div><div style="font-size:18px; font-weight:bold; color:#22d3ee;">' + (allProfiles || []).length + '</div><div style="font-size:11px; color:#94a3b8;">Membres</div></div>';
  html += '<div><div style="font-size:18px; font-weight:bold; color:#22d3ee;">' + (totalDubs || 0) + '</div><div style="font-size:11px; color:#94a3b8;">Doublages</div></div>';
  html += '<div><div style="font-size:18px; font-weight:bold; color:#ef4444;">' + (recentLikes || []).length + '</div><div style="font-size:11px; color:#94a3b8;">Derniers Likes</div></div>';
  html += '</div></div>';

  html += '<div class="card" style="margin-bottom:12px;">';
  html += '<h3 style="color:#22d3ee; font-size:13px; margin-bottom:6px;">👥 Modération des membres (' + (allProfiles || []).length + ')</h3>';
  html += '<div style="font-size:12px; color:#cbd5e1; max-height:160px; overflow-y:auto;">';
  (allProfiles || []).forEach(p => {
    const safeName = (p.username || 'Membre').replace(/'/g, "\\'");
    html += '<div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px solid rgba(255,255,255,0.05);">';
        html += '<span onclick="viewPublicProfile(\'' + p.id + '\', \'' + safeName + '\')" style="color:#22d3ee; font-weight:bold; cursor:pointer; text-decoration:underline;">@' + (p.username || 'Membre') + (p.is_banned ? ' <b style="color:#ef4444;">(Banni)</b>' : '') + '</span>';

    if (p.id !== currentUser.id) {
      if (p.is_banned) {
        html += '<button onclick="toggleBanUser(\'' + p.id + '\', \'' + safeName + '\', false)" style="background:#22c55e; color:#000; border:none; border-radius:6px; padding:3px 8px; font-size:11px; cursor:pointer;">✅ Réintégrer</button>';
      } else {
        html += '<button onclick="toggleBanUser(\'' + p.id + '\', \'' + safeName + '\', true)" style="background:#ef4444; color:#fff; border:none; border-radius:6px; padding:3px 8px; font-size:11px; cursor:pointer;">🚫 Exclure</button>';
      }
    }
    html += '</div>';
  });
  html += '</div></div>';
  html += '<div class="card" style="margin-bottom:12px;">';
  html += '<h3 style="color:#22d3ee; font-size:13px; margin-bottom:8px;">❤️ Qui a liké récemment</h3>';
  if (recentLikes && recentLikes.length > 0) {
    recentLikes.forEach(l => {
      const who = userMap[l.user_id] || 'Un membre';
      const videoName = dubMap[l.dub_id] || 'un doublage';
      html += '<div style="font-size:12px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.05);">';
      html += '<b style="color:#22d3ee;">@' + who + '</b> a liké <i>"' + videoName + '"</i></div>';
    });
  } else {
    html += '<p style="font-size:12px; color:#94a3b8;">Aucun like pour le moment.</p>';
  }
  html += '</div>';

  html += '<div class="card"><h2 style="color:#c084fc; font-size:15px; margin-bottom:10px;">⚡ Ajouter une Bande Rythmo</h2>';
  html += '<input id="tplTitle" type="text" placeholder="Titre de la scène" />';
  html += '<select id="tplCat"><option value="Homme">Homme</option><option value="Femme">Femme</option><option value="Duo">Duo</option></select>';
  html += '<input id="tplFile" type="file" accept="video/mp4,video/*" />';
  html += '<button onclick="uploadTemplate()" class="btn-cyan" style="width:100%; background:#9333ea; color:#fff;">Envoyer</button></div>';

  view.innerHTML = html;
}

async function toggleBanUser(targetUserId, username, shouldBan) {
  const msg = shouldBan 
    ? "Exclure @" + username + " et supprimer TOUTES ses vidéos ?" 
    : "Réintégrer @" + username + " sur DubVoice ?";
  if (!confirm(msg)) return;

  try {
    const { error: banErr } = await sb.from('profiles').update({ is_banned: shouldBan }).eq('id', targetUserId);
    if (banErr) throw banErr;

    if (shouldBan) {
      const { data: userDubs } = await sb.from('dubs').select('id, video_url').eq('user_id', targetUserId);
      if (userDubs && userDubs.length > 0) {
        const paths = userDubs.map(d => decodeURIComponent(d.video_url.split('/videos/')[1])).filter(Boolean);
        if (paths.length > 0) await sb.storage.from('videos').remove(paths);
        await sb.from('dubs').delete().eq('user_id', targetUserId);
      }
      alert("🚫 @" + username + " a été exclu et ses vidéos ont été supprimées.");
    } else {
      alert("✅ @" + username + " a été réintégré.");
    }
    showAdmin();
  } catch (err) {
    alert("❌ Erreur modération : " + err.message);
  }
}


async function uploadTemplate() {
  const title = document.getElementById('tplTitle').value, category = document.getElementById('tplCat').value, file = document.getElementById('tplFile').files[0];
  if (!title || !file) return alert("Titre et MP4 requis !");
  const path = 'templates/' + Date.now() + '_' + file.name;
  const { error } = await sb.storage.from('videos').upload(path, file);
  if (error) return alert(error.message);
  const { data: { publicUrl } } = sb.storage.from('videos').getPublicUrl(path);
  await sb.from('rythmo_templates').insert({ title, category, video_url: publicUrl });
  alert("✅ Bande rythmo ajoutée !"); showTemplates();
}

function showSearch() {
  document.getElementById('appView').innerHTML = '<div class="card" style="margin-bottom:12px;"><h2 style="color:#22d3ee; font-size:15px; margin-bottom:10px;">🔍 Rechercher un doubleur</h2><div style="display:flex; gap:6px;"><input id="searchInput" type="text" placeholder="Tape un pseudo (ex: Jeanmi)..." oninput="searchUsers()" style="margin-bottom:0;" /></div></div><div id="searchResults"></div>';
}

async function searchUsers() {
  const q = document.getElementById('searchInput').value.trim();
  const box = document.getElementById('searchResults');
  if (!q) { box.innerHTML = ''; return; }
  const { data: users } = await sb.from('profiles').select('*').ilike('username', '%' + q + '%').limit(15);
  if (!users || users.length === 0) {
    box.innerHTML = '<p style="text-align:center; color:#94a3b8; font-size:12px;">Aucun utilisateur trouvé.</p>';
    return;
  }
  let html = '';
  users.forEach(u => {
    html += '<div onclick="viewPublicProfile(\'' + u.id + '\', \'' + u.username.replace(/'/g, "\\'") + '\')" class="card" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; cursor:pointer;">';
    html += '<span style="color:#22d3ee; font-weight:bold; font-size:14px;">@' + u.username + '</span>';
    html += '<span style="font-size:11px; color:#94a3b8;">Voir ses doublages →</span></div>';
  });
  box.innerHTML = html;
}

async function viewPublicProfile(userId, username) {
  const view = document.getElementById('appView');
  view.innerHTML = '<p style="text-align:center; color:#22d3ee; font-size:13px;">Chargement du profil de @' + username + '...</p>';
  const { data: userDubs } = await sb.from('dubs').select('*').eq('user_id', userId).order('created_at', { ascending: false });

  const dubIds = (userDubs || []).map(d => d.id);
  let likesList = [], commentsList = [];
  if (dubIds.length > 0) {
    const { data: l } = await sb.from('likes').select('dub_id').in('dub_id', dubIds);
    const { data: c } = await sb.from('comments').select('dub_id').in('dub_id', dubIds);
    likesList = l || [];
    commentsList = c || [];
  }

  let html = '<div class="card" style="text-align:center; margin-bottom:12px;">';
  html += '<button onclick="showSearch()" style="float:left; background:none; border:none; color:#94a3b8; font-size:12px; cursor:pointer;">← Retour</button>';
  html += '<h2 style="color:#22d3ee; font-size:16px;">@' + username + '</h2>';
  html += '<p style="font-size:12px; color:#94a3b8; margin-top:4px;">' + (userDubs || []).length + ' doublage(s) publié(s)</p></div><div class="grid-2">';

  if (userDubs && userDubs.length > 0) {
    userDubs.forEach(d => {
      const nbLikes = likesList.filter(x => x.dub_id === d.id).length;
      const nbComments = commentsList.filter(x => x.dub_id === d.id).length;
      html += '<div style="background:#0f172a; border-radius:10px; overflow:hidden; padding-bottom:6px;">';
      html += '<video src="' + d.video_url + '" controls playsinline style="aspect-ratio:9/16; background:#000; width:100%; display:block;"></video>';
      html += '<div style="display:flex; justify-content:space-around; align-items:center; padding-top:6px;">';
      html += '<button onclick="toggleLike(\'' + d.id + '\', this)" style="background:none; border:none; color:#fff; font-size:13px; cursor:pointer;">❤️ <span>' + nbLikes + '</span></button>';
      html += '<button onclick="commentDub(\'' + d.id + '\')" style="background:none; border:none; color:#22d3ee; font-size:13px; cursor:pointer;">💬 <span>' + nbComments + '</span></button>';
      html += '</div></div>';
    });
  } else {
    html += '<p style="color:#94a3b8; font-size:12px; grid-column:span 2; text-align:center;">Aucun doublage publié.</p>';
  }
  html += '</div>';
  view.innerHTML = html;
}

function replyToComment(username) {
  const input = document.getElementById('commentInput');
  if (input) {
    input.value = '@' + username + ' ';
    input.focus();
  }
}

async function commentDub(dubId) {
  activeCommentDubId = dubId;
  let modal = document.getElementById('commentModal');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="commentModal" style="position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;"><div style="background:#0f172a;border:1px solid #22d3ee;border-radius:14px;width:100%;max-width:400px;padding:16px;color:#fff;"><div style="display:flex;justify-content:space-between;margin-bottom:10px;"><b style="color:#22d3ee;">💬 Avis</b><button onclick="closeCommentModal()" style="background:none;border:none;color:#fff;font-size:18px;">✕</button></div><div id="commentList" style="max-height:200px;overflow-y:auto;margin-bottom:10px;"></div><div style="display:flex;gap:6px;"><input id="commentInput" type="text" placeholder="Ton avis..." style="flex:1;padding:8px;border-radius:8px;background:#1e293b;color:#fff;border:1px solid #334155;"/><button onclick="submitComment()" style="background:#06b6d4;color:#000;font-weight:bold;border:none;border-radius:8px;padding:0 12px;">OK</button></div></div></div>');
    modal = document.getElementById('commentModal');
  }
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  const list = document.getElementById('commentList');
  list.innerHTML = '<p style="color:#94a3b8;font-size:12px;">Chargement...</p>';

  const { data: comments } = await sb.from('comments').select('*').eq('dub_id', dubId).order('created_at', { ascending: true });
  const userIds = Array.from(new Set((comments || new Array()).map(c => c.user_id)));
  let userMap = {};
  if (userIds.length > 0) {
    const { data: profiles } = await sb.from('profiles').select('id, username').in('id', userIds);
    userMap = Object.fromEntries((profiles || new Array()).map(p => [p.id, p.username]));
  }

  list.innerHTML = (!comments || comments.length === 0)
    ? '<p style="color:#94a3b8;font-size:12px;">Aucun avis pour le moment.</p>'
    : comments.map(c => {
        const author = userMap[c.user_id] || 'Membre';
        const safeAuthor = author.replace(/'/g, "\\'");
        return '<div style="font-size:12px;margin-bottom:6px;border-bottom:1px solid #1e293b;padding-bottom:4px;display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">' +
               '<div><b style="color:#22d3ee;">@' + author + '</b> : ' + c.content + '</div>' +
               '<button onclick="replyToComment(\'' + safeAuthor + '\')" style="background:none;border:none;color:#94a3b8;font-size:11px;cursor:pointer;white-space:nowrap;">↩️ Répondre</button>' +
               '</div>';
      }).join('');
}


function closeCommentModal() {
  const modal = document.getElementById('commentModal');
  if (modal) { modal.classList.add('hidden'); modal.style.display = 'none'; }
}

async function submitComment() {
  if (!currentUser) return openAuth();
  const input = document.getElementById('commentInput');
  const content = input ? input.value.trim() : '';
  if (!content || !activeCommentDubId) return;

  const { error } = await sb.from('comments').insert({ user_id: currentUser.id, dub_id: activeCommentDubId, content });
  if (error) return alert("Erreur : " + error.message);
  input.value = '';
  commentDub(activeCommentDubId);
}

init();
