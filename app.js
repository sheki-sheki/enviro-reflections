const $ = (id) => document.getElementById(id);
const cfg = window.APP_CONFIG;
const U = window.Utils;
const sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

let currentUser = null;
let isOwner = false;

window.addEventListener('load', () => {
  setTimeout(() => $('loader').classList.add('hidden'), 1800);
});

function showAuth() { $('authModal').classList.remove('hidden'); }
function hideAuth() { $('authModal').classList.add('hidden'); }

$('emailInput').addEventListener('input', (e) => {
  const email = e.target.value.trim().toLowerCase();
  const wrap = $('ownerPassWrap');
  if (cfg.OWNER_EMAILS.includes(email)) wrap.classList.remove('hidden');
  else wrap.classList.add('hidden');
});

$('loginBtn').addEventListener('click', async () => {
  const email = $('emailInput').value.trim().toLowerCase();
  const remember = $('rememberEmail').checked;
  const msg = $('authMsg');
  if (!U.isValidEmail(email)) { msg.textContent = 'Please enter a valid email.'; return; }

  if (cfg.OWNER_EMAILS.includes(email)) {
    const pwd = $('passInput').value;
    if (!pwd) { msg.textContent = 'Owner password required.'; return; }
    const { error } = await sb.auth.signInWithPassword({ email, password: pwd });
    if (error) {
      const { error: se } = await sb.auth.signUp({ email, password: pwd });
      if (se) { msg.textContent = se.message; return; }
    }
  } else {
    const { error } = await sb.auth.signInAnonymously();
    if (error) { msg.textContent = error.message; return; }
  }

  const { data: { user } } = await sb.auth.getUser();
  await sb.from('profiles').upsert({
    id: user.id,
    email: email,
    role: cfg.OWNER_EMAILS.includes(email) ? 'owner' : 'guest',
    remember_email: remember,
  });

  await sb.from('visitors').insert({ email: email });

  if (remember) localStorage.setItem('rememberedEmail', email);
  else localStorage.removeItem('rememberedEmail');

  hideAuth();
  bootApp();
});

async function bootApp() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) { showAuth(); return; }

  const { data: prof } = await sb.from('profiles').select('*').eq('id', user.id).single();
  const email = prof?.email || user.email || localStorage.getItem('rememberedEmail') || '';
  currentUser = { email, remember: !!prof?.remember_email };

  const { data: ownerCheck } = await sb.rpc('is_owner');
  isOwner = !!ownerCheck;

  $('userChip').textContent = `${email} (${isOwner ? 'owner' : 'guest'})`;

  if (isOwner) $('ownerPanel').classList.remove('hidden');
  loadReflections();
  if (isOwner) loadVisitors();
}

(async () => {
  const remembered = localStorage.getItem('rememberedEmail');
  if (remembered) {
    $('emailInput').value = remembered;
    $('rememberEmail').checked = true;
    if (cfg.OWNER_EMAILS.includes(remembered)) $('ownerPassWrap').classList.remove('hidden');
  }
  const { data: { session } } = await sb.auth.getSession();
  if (session) bootApp();
  else showAuth();
})();

async function loadReflections() {
  const { data, error } = await sb.from('reflections').select('*').order('created_at', { ascending: false });
  if (error) { console.error(error); return; }
  const container = $('reflections');
  container.innerHTML = '';
  for (const r of data || []) {
    const div = document.createElement('div');
    div.className = 'reflection';
    const safeLink = r.link_url ? U.safeUrl(r.link_url) : null;
    const tags = U.parseTags(r.tags || '');
    div.innerHTML = `
      <h3>${U.escapeHtml(r.title)}</h3>
      ${tags.length ? `<div class="tags">🏷️ ${tags.map(U.escapeHtml).join(', ')}</div>` : ''}
      <p>${U.escapeHtml(r.content)}</p>
      ${r.show_thumbnail && r.thumbnail_url ? `<img class="thumb" src="${U.escapeHtml(r.thumbnail_url)}" alt="thumbnail"/>` : ''}
      ${r.content_after ? `<p>${U.escapeHtml(r.content_after)}</p>` : ''}
      ${safeLink ? `<a class="link" href="${U.escapeHtml(safeLink)}" target="_blank" rel="noopener">🔗 Link</a><br/>` : ''}
      ${r.file_url ? `<a class="filelink" href="${U.escapeHtml(r.file_url)}" target="_blank">📎 Attachment</a>` : ''}
      ${isOwner ? `<div class="owner-actions"><button class="btn danger" data-delete="${r.id}">🗑️ Delete</button></div>` : ''}
      <div class="reactions" id="reactions-${r.id}"></div>
      <div class="comment-form">
        <input id="cinput-${r.id}" placeholder="Add a comment..." />
        <button class="btn primary" data-comment="${r.id}">Post</button>
      </div>
      <div class="comments" id="comments-${r.id}"></div>
    `;
    container.appendChild(div);
    loadReactions(r.id);
    loadComments(r.id);
  }

  container.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => deleteReflection(btn.dataset.delete));
  });
  container.querySelectorAll('[data-comment]').forEach((btn) => {
    btn.addEventListener('click', () => addComment(btn.dataset.comment));
  });
}

async function addComment(rid) {
  const input = $('cinput-' + rid);
  const text = (input.value || '').trim();
  if (!text || text.length > 1000) return;
  await sb.from('comments').insert({ reflection_id: rid, author_email: currentUser.email, content: text });
  input.value = '';
  loadComments(rid);
}

async function loadComments(rid) {
  const { data } = await sb.from('comments').select('*').eq('reflection_id', rid).order('created_at');
  const el = $('comments-' + rid);
  el.innerHTML = (data || []).map((c) =>
    `<div class="comment"><span class="author">${U.escapeHtml(c.author_email)}</span><br/>${U.escapeHtml(c.content)}</div>`
  ).join('');
}

async function loadReactions(rid) {
  const { data } = await sb.from('reactions').select('*').eq('reflection_id', rid);
  const el = $('reactions-' + rid);
  const counts = {};
  (data || []).forEach((r) => { counts[r.emoji] = (counts[r.emoji] || 0) + 1; });
  let html = '';
  for (const [emoji, n] of Object.entries(counts)) {
    html += `<button class="reaction-btn" data-react="${rid}" data-emoji="${U.escapeHtml(emoji)}">${U.escapeHtml(emoji)} ${n}</button>`;
  }
  html += `<button class="reaction-btn" data-custom="${rid}">➕ React</button>`;
  el.innerHTML = html;
  el.querySelectorAll('[data-react]').forEach((b) => {
    b.addEventListener('click', () => react(b.dataset.react, b.dataset.emoji));
  });
  el.querySelectorAll('[data-custom]').forEach((b) => {
    b.addEventListener('click', () => customReact(b.dataset.custom));
  });
}

async function react(rid, emoji) {
  await sb.from('reactions').insert({ reflection_id: rid, author_email: currentUser.email, emoji: emoji });
  loadReactions(rid);
}
async function customReact(rid) {
  const emoji = prompt('Enter an emoji for your reaction:');
  if (!emoji) return;
  await react(rid, emoji.trim().slice(0, 16));
}

$('addRefBtn').addEventListener('click', async () => {
  const title = $('refTitle').value.trim();
  const content = $('refContent').value.trim();
  const contentAfter = $('refContentAfter').value.trim();
  const tags = $('refTags').value.trim();
  const link = $('refLink').value.trim();
  const showThumb = $('showThumb').checked;
  const thumbFile = $('refThumb').files[0];
  const attachFile = $('refFile').files[0];
  const msg = $('addMsg');
  if (!title || !content) { msg.textContent = 'Title and content required.'; return; }
  if (title.length > 200 || content.length > 20000) { msg.textContent = 'Title/content too long.'; return; }

  let thumbnail_url = null, file_url = null;
  if (thumbFile) {
    const path = `thumbs/${Date.now()}_${U.safeFileName(thumbFile.name)}`;
    const { error } = await sb.storage.from('reflections').upload(path, thumbFile);
    if (!error) {
      const { data } = sb.storage.from('reflections').getPublicUrl(path);
      thumbnail_url = data.publicUrl;
    }
  }
  if (attachFile) {
    const path = `files/${Date.now()}_${U.safeFileName(attachFile.name)}`;
    const { error } = await sb.storage.from('reflections').upload(path, attachFile);
    if (!error) {
      const { data } = sb.storage.from('reflections').getPublicUrl(path);
      file_url = data.publicUrl;
    }
  }

  const safeLink = link ? U.safeUrl(link) : null;
  if (link && !safeLink) { msg.textContent = 'Invalid link URL.'; return; }

  const { error } = await sb.from('reflections').insert({
    title, content, content_after: contentAfter || null, link_url: safeLink, thumbnail_url, file_url, show_thumbnail: showThumb,
    created_by: currentUser.email, tags: tags || null,
  });
  if (error) { msg.textContent = error.message; return; }
  msg.textContent = 'Published! 🎉';
  $('refTitle').value = '';
  $('refContent').value = '';
  $('refContentAfter').value = '';
  $('refTags').value = '';
  $('refLink').value = '';
  $('refThumb').value = '';
  $('refFile').value = '';
  loadReflections();
});

async function deleteReflection(rid) {
  if (!confirm('Delete this reflection?')) return;
  await sb.from('reflections').delete().eq('id', rid);
  loadReflections();
}

$('exportBtn').addEventListener('click', () => window.print());

async function loadVisitors() {
  const { data } = await sb.from('visitors').select('*').order('visited_at', { ascending: false }).limit(100);
  const el = $('visitorList');
  el.innerHTML = (data || []).map((v) =>
    `<li>${U.escapeHtml(v.email)} — ${new Date(v.visited_at).toLocaleString()}</li>`
  ).join('');
}
