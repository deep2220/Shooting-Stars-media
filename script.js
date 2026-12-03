// This website uses a small Python server instead of Firebase and Google login.
// The server keeps the shared moments; the browser only keeps a nickname and ID.

// Collect the page elements so they are easy to use below.
const byId = (id) => document.getElementById(id);
const nameInput = byId('name-input');
const momentInput = byId('moment-input');
const postForm = byId('post-form');
const postDialog = byId('post-dialog');
const postStatus = byId('post-status');
const anonymousInput = byId('anonymous-input');
const soundToggle = byId('sound-toggle');
const downloadCard = byId('download-card');
const imageInput = byId('image-input');
const chooseImage = byId('choose-image');
const imagePreview = byId('image-preview');
const imagePreviewWrap = byId('image-preview-wrap');
const momentImage = byId('moment-image');
let pendingImage = null;
let imageReadVersion = 0;
let readingImage = false;
const sendButton = byId('send-button');
const status = byId('status');
const skyMessage = byId('sky-message');
const sky = byId('sky');
const starLayer = byId('star-layer');
const dialog = byId('moment-dialog');
const dialogStatus = byId('dialog-status');
const likeButton = byId('like-button');
const commentInput = byId('comment-input');
const commentForm = byId('comment-form');
const commentButton = byId('comment-button');
const commentsList = byId('comments-list');
const viewLastStar = byId('view-last-star');
const reactionButtons = [...document.querySelectorAll('.reaction-button')];
const reactionEmoji = { heart: '❤️', smile: '😊', sparkle: '✨', celebrate: '🎉' };
let lastStarId = null;
let reactionPending = false;

// Give this browser an anonymous ID so it can like a moment only once.
// This is useful for a demo, but it is NOT secure authentication.
// randomUUID needs HTTPS in some browsers; getRandomValues also works on
// a local HTTP network, which is useful when sharing with a phone.
function makeBrowserId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
let userId = localStorage.getItem('shooting-star-user-id');
if (!userId) {
  userId = makeBrowserId();
  localStorage.setItem('shooting-star-user-id', userId);
}
nameInput.value = localStorage.getItem('shooting-star-name') || '';
nameInput.addEventListener('input', () => {
  localStorage.setItem('shooting-star-name', nameInput.value);
});
anonymousInput.checked = localStorage.getItem('shooting-star-anonymous') === 'true';
function syncAnonymous() {
  nameInput.disabled = anonymousInput.checked;
  localStorage.setItem('shooting-star-anonymous', String(anonymousInput.checked));
}
anonymousInput.addEventListener('change', syncAnonymous);
syncAnonymous();
function currentName() {
  return anonymousInput.checked ? 'Anonymous' : nameInput.value.trim() || 'Anonymous';
}

// Open the writing window only when someone wants to add a star.
byId('open-post').addEventListener('click', () => {
  postStatus.textContent = '';
  postDialog.showModal();
});
byId('close-post').addEventListener('click', () => postDialog.close());
// Native dialogs send backdrop clicks to the dialog itself.
function closeOnBackdrop(targetDialog) {
  targetDialog.addEventListener('click', (event) => {
    if (event.target !== targetDialog) return;
    const box = targetDialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) targetDialog.close();
  });
}
closeOnBackdrop(postDialog);
closeOnBackdrop(dialog);

// Create a phone link for this same server. The QR library is stored locally,
// so no outside QR service receives the address.
const qrDialog = byId('qr-dialog');
const qrUrl = byId('qr-url');
const qrWarning = byId('qr-warning');
const qrStatus = byId('qr-status');
const qrCanvas = byId('qr-canvas');
const copyQrButton = byId('copy-qr-link');
let activeQrLink = '';
closeOnBackdrop(qrDialog);
function makePhoneLink(value) {
  const link = new URL(value);
  if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) {
    throw new Error('Enter a valid HTTP or HTTPS link without credentials.');
  }
  link.hash = '';
  link.searchParams.set('add', '1');
  return link;
}
function drawPhoneQr() {
  try {
    const link = makePhoneLink(qrUrl.value.trim());
    if (typeof qrcode !== 'function') throw new Error('The QR library could not load.');
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const code = qrcode(0, 'M');
    code.addData(link.href);
    code.make();
    // Black modules on white and a four-module border make scanning reliable.
    const count = code.getModuleCount();
    const scale = 6, quiet = 4;
    qrCanvas.width = qrCanvas.height = (count + quiet * 2) * scale;
    const ctx = qrCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not draw the QR code.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, qrCanvas.width, qrCanvas.height);
    ctx.fillStyle = '#000000';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (code.isDark(row, col)) ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale);
      }
    }
    activeQrLink = link.href;
    qrUrl.value = activeQrLink;
    copyQrButton.disabled = false;
    qrStatus.textContent = '';
    const host = link.hostname.toLowerCase();
    if (host === 'localhost' || host === '[::1]' || host === '::1' || host.startsWith('127.')) {
      qrWarning.textContent = 'A phone cannot use this computer’s localhost address. Replace it with your public HTTPS link or this computer’s reachable local-network address and port, then select Update QR.';
    } else if (link.protocol === 'http:') {
      qrWarning.textContent = 'For a local network link, keep both devices on the same network and the server running. HTTP is not encrypted.';
    } else {
      qrWarning.textContent = '';
    }
  } catch (error) {
    activeQrLink = '';
    copyQrButton.disabled = true;
    const ctx = qrCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, qrCanvas.width, qrCanvas.height);
    qrWarning.textContent = '';
    qrStatus.textContent = error.message || 'Could not create the QR code. Check the link.';
  }
}
byId('open-qr').addEventListener('click', () => {
  // Do not include incidental query parameters from the current browser.
  const link = new URL(window.location.href);
  link.search = '';
  link.hash = '';
  qrUrl.value = link.href;
  drawPhoneQr();
  qrDialog.showModal();
});
byId('close-qr').addEventListener('click', () => qrDialog.close());
byId('update-qr').addEventListener('click', drawPhoneQr);
qrUrl.addEventListener('input', () => {
  copyQrButton.disabled = true;
  qrStatus.textContent = 'Select Update QR to use the edited link.';
});
copyQrButton.addEventListener('click', async () => {
  if (!activeQrLink) return;
  try {
    await navigator.clipboard.writeText(activeQrLink);
    qrStatus.textContent = 'Phone link copied!';
  } catch (error) {
    qrUrl.focus();
    qrUrl.select();
    qrStatus.textContent = 'Copy the selected link from the field above.';
  }
});

// Sound is never played on page load. The browser remembers the sound setting.
let soundOn = localStorage.getItem('shooting-star-sound') !== 'off';
let audioContext = null;
function updateSoundButton() {
  soundToggle.setAttribute('aria-pressed', String(soundOn));
  soundToggle.innerHTML = soundOn ? '♫ <span>Sound on</span>' : '♪ <span>Sound off</span>';
  soundToggle.setAttribute('aria-label', soundOn ? 'Mute sound effects' : 'Unmute sound effects');
}
updateSoundButton();
soundToggle.addEventListener('click', () => {
  soundOn = !soundOn;
  localStorage.setItem('shooting-star-sound', soundOn ? 'on' : 'off');
  updateSoundButton();
});
// Prepare audio during the send-button gesture, but play only after a successful save.
function prepareChime() {
  if (!soundOn) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audioContext ||= new Audio();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch (error) { console.warn('Sound is unavailable:', error); }
}
function playChime() {
  if (!soundOn || !audioContext || audioContext.state !== 'running') return;
  try {
    const start = audioContext.currentTime;
    [523.25, 659.25, 783.99].forEach((frequency, i) => {
      const tone = audioContext.createOscillator();
      const volume = audioContext.createGain();
      const at = start + i * 0.14;
      tone.type = 'sine';
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.025, at + 0.04);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
      tone.connect(volume).connect(audioContext.destination);
      tone.start(at);
      tone.stop(at + 0.81);
    });
  } catch (error) { console.warn('Could not play the chime:', error); }
}

// A quiet click plays for every button, but only if sound is enabled.
// The sound starts on an actual click, never automatically on page load.
async function playButtonSound() {
  if (!soundOn) return;
  prepareChime();
  try {
    if (!audioContext) return;
    if (audioContext.state === 'suspended') await audioContext.resume();
    if (!soundOn || audioContext.state !== 'running') return;
    const at = audioContext.currentTime;
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(760, at);
    tone.frequency.exponentialRampToValueAtTime(610, at + 0.09);
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.012, at + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
    tone.connect(volume).connect(audioContext.destination);
    tone.start(at);
    tone.stop(at + 0.14);
  } catch (error) { console.warn('Button sound is unavailable:', error); }
}
document.addEventListener('click', (event) => {
  const button = event.composedPath().find((node) => node instanceof HTMLButtonElement);
  if (button) playButtonSound();
});

// Fetch JSON from the server. Any error becomes a readable message.
async function request(url, data) {
  const options = data ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  } : {};
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function showError(error, element = status) {
  console.error(error);
  element.textContent = error.message || 'Could not connect to the sky. Is the server running?';
}

// Each star is a button: it can be clicked, tapped, or reached using Tab.
function makeStar(moment, isNew = false) {
  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'star cluster-star';
  if (isNew) {
    star.classList.add('star-born');
    const burst = document.createElement('span');
    burst.className = 'birth-burst';
    burst.setAttribute('aria-hidden', 'true');
    star.append(burst);
    setTimeout(() => { star.classList.remove('star-born'); burst.remove(); }, 2200);
  }
  star.setAttribute('aria-label', `Read ${moment.authorName}'s moment`);
  star.title = `A moment by ${moment.authorName}`;
  // More likes make a star grow, up to a comfortable maximum size.
  star.style.setProperty('--size', `${Math.min(44, 17 + Math.sqrt(moment.likes || 0) * 7)}px`);
  star.addEventListener('click', () => openMoment(moment.id));
  return star;
}

// Keep all shared stars on screen. Existing stars keep their animation.
const visibleStars = new Map();
let lastMoments = [];
let lastLayoutKey = '';
let firstSkyLoad = true;
let skyRequest = 0;
async function refreshSky() {
  const number = ++skyRequest;
  try {
    const moments = await request(`/api/moments?user=${encodeURIComponent(userId)}`);
    if (number !== skyRequest) return;
    const ids = new Set(moments.map((moment) => moment.id));
    for (const [id, star] of visibleStars) {
      if (!ids.has(id)) {
        star.remove();
        visibleStars.delete(id);
      }
    }
    const mostLikes = Math.max(0, ...moments.map((moment) => moment.likes || 0));
    for (const moment of moments) {
      if (!visibleStars.has(moment.id)) {
        const star = makeStar(moment, !firstSkyLoad);
        visibleStars.set(moment.id, star);
        starLayer.append(star);
      }
      // Show the most popular reaction and the total on the moving star.
      const star = visibleStars.get(moment.id);
      // Likes grow the star gradually; all tied leaders get a special glow.
      star.style.setProperty('--size', `${Math.min(44, 17 + Math.sqrt(moment.likes || 0) * 7)}px`);
      star.classList.toggle('featured', mostLikes > 0 && moment.likes === mostLikes);
      let badge = star.querySelector('.star-reactions');
      const counts = moment.reactionCounts || {};
      const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      const total = ranked.reduce((sum, entry) => sum + entry[1], 0);
      if (total) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'star-reactions';
          badge.setAttribute('aria-hidden', 'true');
          star.append(badge);
        }
        badge.textContent = `${reactionEmoji[ranked[0][0]] || '✦'} ${total}`;
      } else if (badge) {
        badge.remove();
      }
      star.setAttribute('aria-label', `Read ${moment.authorName}'s moment, ${moment.likes} likes and ${total} reactions`);
    }
    lastMoments = moments;
    layoutStars(moments);
    firstSkyLoad = false;
    skyMessage.hidden = moments.length > 0;
    if (!moments.length) skyMessage.textContent = 'The sky is waiting for its first happy moment.';
  } catch (error) {
    skyMessage.hidden = false;
    skyMessage.textContent = "Couldn't load the sky. Is the server running?";
    console.error(error);
  }
}

// Make small groups of real posts, trying to mix different displayed names.
// Anonymous posts cannot be reliably linked to a person without login, so
// each is treated as unknown rather than guessing who created it.
function groupMoments(moments) {
  const buckets = new Map();
  for (const moment of moments) {
    const name = (moment.authorName || '').trim().toLowerCase();
    const key = !name || name === 'anonymous' ? `unknown:${moment.id}` : name;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(moment);
  }
  const groups = [];
  let remaining = moments.length;
  while (remaining > 0) {
    const items = [];
    // First take one from each name, so a group mixes people when possible.
    for (const bucket of buckets.values()) {
      if (bucket.length && items.length < 4) {
        items.push(bucket.shift());
        remaining--;
      }
    }
    // If there aren't enough different names, include remaining moments too.
    for (const bucket of buckets.values()) {
      while (bucket.length && items.length < 4) {
        items.push(bucket.shift());
        remaining--;
      }
    }
    groups.push({ items });
  }
  return groups;
}

// Each point below is one actual post, not a decorative fake star.
// Different group sizes get different shapes, and groups drift as a whole.
function layoutStars(moments) {
  const width = sky.clientWidth;
  if (!width) return;
  const layoutKey = `${width}:${moments.map((moment) => moment.id).join(',')}`;
  // A like or comment updates the star without rebuilding the constellation.
  if (layoutKey === lastLayoutKey) return;
  lastLayoutKey = layoutKey;
  const groups = groupMoments(moments);
  const usableWidth = Math.max(1, width - 48);
  const columns = Math.max(1, Math.floor((usableWidth + 20) / 280));
  const rows = Math.ceil(groups.length / columns);
  // The sky becomes taller as needed so separate constellations have room.
  sky.style.minHeight = `${Math.max(620, rows * 240 + 160)}px`;
  const patterns = {
    1: [[130, 98]],
    2: [[69, 74], [190, 127]],
    3: [[55, 118], [130, 48], [205, 130]],
    4: [[52, 110], [109, 43], [194, 65], [204, 151]]
  };
  const fragment = document.createDocumentFragment();
  groups.forEach((group, groupIndex) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'constellation-group';
    wrapper.style.setProperty('--float-time', `${24 + (groupIndex % 5) * 4}s`);
    wrapper.style.setProperty('--float-delay', `${-(groupIndex % 7) * 2}s`);
    const ns = 'http://www.w3.org/2000/svg';
    const lines = document.createElementNS(ns, 'svg');
    lines.setAttribute('viewBox', '0 0 260 200');
    lines.setAttribute('preserveAspectRatio', 'none');
    lines.setAttribute('aria-hidden', 'true');
    lines.classList.add('constellation-lines');
    // Flip each pattern deterministically to give the groups different shapes.
    const seed = parseInt(group.items[0].id.slice(0, 2), 16) || 0;
    const points = patterns[group.items.length].map(([x, y]) => [
      seed & 1 ? 260 - x : x,
      seed & 2 ? 200 - y : y
    ]);
    if (points.length > 1) {
      const path = document.createElementNS(ns, 'polyline');
      path.setAttribute('points', points.map(([x, y]) => `${x},${y}`).join(' '));
      path.setAttribute('pathLength', '1');
      lines.append(path);
    }
    wrapper.append(lines);
    group.items.forEach((moment, index) => {
      const star = visibleStars.get(moment.id);
      if (!star) return;
      star.style.left = `${points[index][0] / 260 * 100}%`;
      star.style.top = `${points[index][1]}px`;
      star.style.setProperty('--glimmer-delay', `${-(index % 4) * .7}s`);
      wrapper.append(star);
    });
    fragment.append(wrapper);
  });
  starLayer.replaceChildren(fragment);
}
// Recalculate the grid for narrow and wide screens.
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => layoutStars(lastMoments), 120);
});

// A server-sent event tells every open browser when something changes.
// A slow backup refresh also helps if a network proxy interrupts the stream.
const liveUpdates = new EventSource('/api/events');
liveUpdates.onmessage = () => {
  refreshSky();
  if (selectedMomentId) refreshMoment(selectedMomentId);
};
setInterval(() => {
  refreshSky();
  if (selectedMomentId) refreshMoment(selectedMomentId);
}, 5000);
refreshSky();

// Keep the character counter up to date, including after inserting an emoji.
function updateCharacterCount() {
  byId('character-count').textContent = `${momentInput.value.length} / 140`;
}
momentInput.addEventListener('input', updateCharacterCount);

// The emoji picker inserts at the cursor (or replaces the selected text).
const emojiToggle = byId('emoji-toggle');
const emojiPicker = byId('emoji-picker');
function closeEmojiPicker() {
  emojiPicker.hidden = true;
  emojiToggle.setAttribute('aria-expanded', 'false');
}
emojiToggle.addEventListener('click', () => {
  const opening = emojiPicker.hidden;
  emojiPicker.hidden = !opening;
  emojiToggle.setAttribute('aria-expanded', String(opening));
});
emojiPicker.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-emoji]');
  if (!button) return;
  const emoji = button.dataset.emoji;
  const start = momentInput.selectionStart;
  const end = momentInput.selectionEnd;
  // HTML maxlength counts UTF-16 units, so some emoji use two or more slots.
  const newLength = momentInput.value.length - (end - start) + emoji.length;
  if (newLength > momentInput.maxLength) {
    postStatus.textContent = 'That emoji would exceed the 140-character limit.';
    momentInput.focus();
    return;
  }
  momentInput.setRangeText(emoji, start, end, 'end');
  updateCharacterCount();
  postStatus.textContent = '';
  momentInput.focus();
});
// Clicking elsewhere closes the picker without changing the draft.
document.addEventListener('click', (event) => {
  if (!event.target.closest('.emoji-area')) closeEmojiPicker();
});

// Read one optional photo into memory and show a preview before posting.
function clearPhoto() {
  imageReadVersion++;
  pendingImage = null;
  readingImage = false;
  imageInput.value = '';
  imagePreview.removeAttribute('src');
  imagePreviewWrap.hidden = true;
}
chooseImage.addEventListener('click', () => imageInput.click());
byId('remove-image').addEventListener('click', () => {
  clearPhoto();
  postStatus.textContent = '';
  sendButton.disabled = false;
});
imageInput.addEventListener('change', () => {
  const file = imageInput.files[0];
  if (!file) return;
  const version = ++imageReadVersion;
  pendingImage = null;
  imagePreviewWrap.hidden = true;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    imageInput.value = '';
    readingImage = false;
    postStatus.textContent = 'Please choose a JPG, PNG or WebP image smaller than 2 MB.';
    sendButton.disabled = false;
    return;
  }
  readingImage = true;
  sendButton.disabled = true;
  postStatus.textContent = 'Preparing your photo...';
  const reader = new FileReader();
  reader.onload = () => {
    if (version !== imageReadVersion) return;
    pendingImage = reader.result;
    imagePreview.src = pendingImage;
    imagePreviewWrap.hidden = false;
    readingImage = false;
    sendButton.disabled = false;
    postStatus.textContent = '';
  };
  reader.onerror = () => {
    if (version !== imageReadVersion) return;
    clearPhoto();
    sendButton.disabled = false;
    postStatus.textContent = 'Could not read that image. Please try another.';
  };
  reader.readAsDataURL(file);
});

// Send a new moment to the server.
postForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = momentInput.value.trim();
  if (!text || readingImage) return;
  prepareChime();
  sendButton.disabled = true;
  chooseImage.disabled = true;
  imageInput.disabled = true;
  postStatus.textContent = 'Sending your star...';
  try {
    const result = await request('/api/moments', { text, authorName: currentName(), image: pendingImage });
    // The sender can immediately open their own new star to react or comment.
    lastStarId = result.id;
    viewLastStar.hidden = false;
    momentInput.value = '';
    clearPhoto();
    updateCharacterCount();
    closeEmojiPicker();
    postStatus.textContent = '';
    if (postDialog.open) postDialog.close();
    playChime();
    status.textContent = 'Your star is in the sky!';
    await refreshSky();
  } catch (error) {
    showError(error, postDialog.open ? postStatus : status);
  } finally {
    sendButton.disabled = false;
    chooseImage.disabled = false;
    imageInput.disabled = false;
  }
});

// This shortcut lets the sender find their newest star without chasing it.
viewLastStar.addEventListener('click', () => {
  if (lastStarId) openMoment(lastStarId);
});

// Show the chosen star and update its likes and comments whenever they change.
let selectedMomentId = null;
let selectedMoment = null;
let detailRequest = 0;
function openMoment(id) {
  selectedMomentId = id;
  selectedMoment = null;
  downloadCard.disabled = true;
  momentImage.hidden = true;
  momentImage.removeAttribute('src');
  dialogStatus.textContent = '';
  byId('dialog-title').textContent = 'Loading...';
  byId('dialog-author').textContent = '';
  byId('dialog-time').textContent = '';
  commentsList.replaceChildren();
  commentInput.value = '';
  likeButton.disabled = true;
  for (const button of reactionButtons) {
    button.disabled = true;
    button.setAttribute('aria-pressed', 'false');
    button.querySelector('span').textContent = '0';
  }
  if (!dialog.open) dialog.showModal();
  refreshMoment(id);
}
async function refreshMoment(id) {
  const number = ++detailRequest;
  try {
    const moment = await request(`/api/moments/${id}?user=${encodeURIComponent(userId)}`);
    if (selectedMomentId !== id || number !== detailRequest || !dialog.open) return;
    // Use textContent instead of HTML for anything that a visitor wrote.
    selectedMoment = moment;
    downloadCard.disabled = false;
    byId('dialog-title').textContent = moment.text;
    momentImage.hidden = !moment.imageUrl;
    if (moment.imageUrl && momentImage.getAttribute('src') !== moment.imageUrl) momentImage.src = moment.imageUrl;
    if (!moment.imageUrl) momentImage.removeAttribute('src');
    byId('dialog-author').textContent = moment.authorName;
    byId('dialog-time').textContent = new Date(moment.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    byId('like-count').textContent = moment.likes;
    byId('like-icon').textContent = moment.liked ? '♥' : '♡';
    likeButton.setAttribute('aria-pressed', String(moment.liked));
    if (!likePending) likeButton.disabled = false;
    // Show everyone's reaction counts and highlight this browser's choice.
    for (const button of reactionButtons) {
      const reaction = button.dataset.reaction;
      button.querySelector('span').textContent = (moment.reactionCounts || {})[reaction] || 0;
      button.setAttribute('aria-pressed', String(moment.myReaction === reaction));
      button.disabled = reactionPending;
    }
    commentsList.replaceChildren();
    if (!moment.comments.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-comments';
      empty.textContent = 'Be the first to leave a kind note.';
      commentsList.append(empty);
    }
    for (const comment of moment.comments) {
      const row = document.createElement('div');
      row.className = 'comment';
      const author = document.createElement('strong');
      author.textContent = comment.authorName;
      const text = document.createElement('p');
      text.textContent = comment.text;
      row.append(author, text);
      commentsList.append(row);
    }
  } catch (error) {
    if (selectedMomentId === id) showError(error, dialogStatus);
  }
}
byId('close-dialog').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  selectedMomentId = null;
  selectedMoment = null;
  downloadCard.disabled = true;
  detailRequest++;
});

// Toggle this browser's like. The server prevents duplicate likes for its ID.
let likePending = false;
likeButton.addEventListener('click', async () => {
  if (!selectedMomentId || likePending) return;
  const id = selectedMomentId;
  likePending = true;
  likeButton.disabled = true;
  dialogStatus.textContent = '';
  try {
    await request(`/api/moments/${id}/like`, { userId });
    await refreshMoment(id);
  } catch (error) {
    showError(error, dialogStatus);
  } finally {
    likePending = false;
    if (dialog.open) likeButton.disabled = false;
  }
});

// Anyone, including the original sender, may choose a reaction.
// Choose another to change it, or tap the same one again to remove it.
for (const button of reactionButtons) {
  button.addEventListener('click', async () => {
    if (!selectedMomentId || reactionPending) return;
    const id = selectedMomentId;
    reactionPending = true;
    reactionButtons.forEach((item) => { item.disabled = true; });
    dialogStatus.textContent = '';
    try {
      await request(`/api/moments/${id}/reactions`, { userId, reaction: button.dataset.reaction });
      await Promise.all([refreshMoment(id), refreshSky()]);
    } catch (error) {
      showError(error, dialogStatus);
    } finally {
      reactionPending = false;
      if (dialog.open) reactionButtons.forEach((item) => { item.disabled = false; });
    }
  });
}

// Add a comment to the selected moment.
commentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = commentInput.value.trim();
  if (!text || !selectedMomentId) return;
  const id = selectedMomentId;
  commentButton.disabled = true;
  dialogStatus.textContent = '';
  try {
    await request(`/api/moments/${id}/comments`, { text, authorName: currentName() });
    if (id === selectedMomentId) commentInput.value = '';
    await refreshMoment(id);
  } catch (error) {
    showError(error, dialogStatus);
  } finally {
    commentButton.disabled = false;
  }
});

// Draw a shareable image locally; no user text or image leaves the browser.
// Canvas lets us create a PNG without any extra libraries or build tools.
function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
function drawStar(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 4;
    const r = i % 2 ? radius * 0.23 : radius;
    if (i === 0) ctx.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    else ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}
// Wrap words, and also break very long words so a long URL fits on the card.
function wrapCardText(ctx, text, maxWidth) {
  const result = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { result.push(''); continue; }
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
      if (line) { result.push(line); line = ''; }
      for (const character of Array.from(word)) {
        if (ctx.measureText(line + character).width > maxWidth && line) {
          result.push(line);
          line = '';
        }
        line += character;
      }
    }
    result.push(line);
  }
  return result;
}
downloadCard.addEventListener('click', async () => {
  if (!selectedMoment) return;
  const moment = selectedMoment;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not create an image.');
    // Load an attached image from this same server, if this moment has one.
    let photo = null;
    if (moment.imageUrl) {
      photo = new Image();
      await new Promise((resolve, reject) => {
        photo.onload = resolve;
        photo.onerror = () => reject(new Error('Could not load the photo for the card.'));
        photo.src = moment.imageUrl;
      });
    }
    // Draw a dark frame around the midnight sky.
    ctx.fillStyle = '#0b091b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    roundedRect(ctx, 55, 55, 970, 1240, 54);
    ctx.fillStyle = '#211a39';
    ctx.fill();
    ctx.strokeStyle = '#d5c5ee';
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    roundedRect(ctx, 82, 82, 916, 1186, 42);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // A soft cloud, glimmering stars, and a large mango-coloured star.
    ctx.fillStyle = '#d5c5ee';
    ctx.globalAlpha = 0.55;
    roundedRect(ctx, 739, 194, 182, 50, 25); ctx.fill();
    ctx.beginPath(); ctx.arc(798, 193, 35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(847, 187, 44, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    [[171,220,12],[335,160,8],[695,175,10],[912,330,8],[186,1010,10],[882,1050,14],[760,1160,7]].forEach(([x,y,r], index) => {
      drawStar(ctx, x, y, r, index % 2 ? '#d5c5ee' : '#FFF9E8');
    });
    ctx.shadowColor = '#FFB84D';
    ctx.shadowBlur = 50;
    drawStar(ctx, 540, photo ? 250 : 375, photo ? 62 : 90, '#FFB84D');
    ctx.shadowBlur = 0;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d5c5ee';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('A LITTLE MOMENT OF JOY', 540, photo ? 365 : 525);
    if (photo) {
      // Crop the image into a rounded rectangle, keeping its centre visible.
      const x = 150, y = 415, width = 780, height = 310;
      const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
      const drawWidth = photo.naturalWidth * scale, drawHeight = photo.naturalHeight * scale;
      ctx.save();
      roundedRect(ctx, x, y, width, height, 30);
      ctx.clip();
      ctx.drawImage(photo, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
      ctx.restore();
    }
    // Scale and wrap the message to stay within the safe area of the card.
    let lines = [];
    let fontSize = photo ? 52 : 70;
    do {
      ctx.font = `${fontSize}px Georgia, serif`;
      // Collapse extra whitespace so unusual line breaks do not overflow the card.
      lines = wrapCardText(ctx, moment.text.replace(/\s+/g, ' ').trim(), 760);
      if (lines.length * fontSize * 1.35 <= (photo ? 210 : 390)) break;
      fontSize -= 2;
    } while (fontSize > 20);
    ctx.fillStyle = '#FFF9E8';
    ctx.font = `${fontSize}px Georgia, serif`;
    const lineHeight = fontSize * 1.35;
    const firstLine = (photo ? 875 : 760) - (lines.length - 1) * lineHeight / 2;
    lines.forEach((line, i) => ctx.fillText(line, 540, firstLine + i * lineHeight));
    ctx.fillStyle = '#d5c5ee';
    ctx.font = '28px sans-serif';
    const author = `— ${moment.authorName}`;
    ctx.fillText(author, 540, 1065, 760);
    ctx.fillStyle = '#FFF9E8';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText('✳  SHOOTING STAR MOMENTS', 540, 1190);
    ctx.font = '21px sans-serif';
    ctx.fillStyle = '#d5c5ee';
    ctx.fillText('Every happy moment deserves a place in the sky.', 540, 1230);
    canvas.toBlob((blob) => {
      if (!blob) { dialogStatus.textContent = 'Could not create the image. Please try again.'; return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'shooting-star-moment.png';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }, 'image/png');
  } catch (error) {
    showError(error, dialogStatus);
  }
});

// QR visitors go straight to the optional writing window. Remove the flag
// from the address afterward so refreshing does not reopen it unexpectedly.
const incomingLink = new URL(window.location.href);
if (incomingLink.searchParams.get('add') === '1') {
  incomingLink.searchParams.delete('add');
  window.history.replaceState(null, '', incomingLink.href);
  postDialog.showModal();
}u