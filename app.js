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
              <button onclick="shareDub('${dub.video_url}')">🔗<span>Partager</span></button>
              <button onclick="showFeed()" title="Re-mélanger" style="background:#06b6d4; color:#000; border-radius:50%; width:36px; height:36px; font-size:16px;">🎲</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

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
