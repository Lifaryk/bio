(async () => {
  const grids = [...document.querySelectorAll('.photo-grid[data-image-folder]')];
  if (!grids.length) return;

  const owner = 'Lifaryk';
  const repo = 'bio';
  const branch = 'main';
  const extensions = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg']);
  const cacheTtlMs = 10 * 60 * 1000;

  const galleryItems = [];
  let activeIndex = -1;

  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.innerHTML = `
    <div class="lightbox-inner">
      <img alt="">
      <div class="lightbox-bar">
        <span class="lightbox-caption"></span>
        <div class="lightbox-controls">
          <button type="button" class="lb-prev" aria-label="Previous image">&lt;-</button>
          <button type="button" class="lb-next" aria-label="Next image">-&gt;</button>
          <button type="button" class="lb-close" aria-label="Close">[x]</button>
        </div>
      </div>
    </div>
  `;
  document.body.append(dialog);

  const lbImg = dialog.querySelector('img');
  const lbCaption = dialog.querySelector('.lightbox-caption');
  const prevBtn = dialog.querySelector('.lb-prev');
  const nextBtn = dialog.querySelector('.lb-next');
  const closeBtn = dialog.querySelector('.lb-close');

  function showAt(index) {
    if (!galleryItems.length) return;
    activeIndex = (index + galleryItems.length) % galleryItems.length;
    const item = galleryItems[activeIndex];
    lbImg.src = item.src;
    lbImg.alt = item.alt;
    lbCaption.textContent = `${item.alt} (${activeIndex + 1}/${galleryItems.length})`;
  }

  function openLightbox(index) {
    showAt(index);
    if (!dialog.open) dialog.showModal();
  }

  prevBtn.addEventListener('click', () => showAt(activeIndex - 1));
  nextBtn.addEventListener('click', () => showAt(activeIndex + 1));
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showAt(activeIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      showAt(activeIndex + 1);
    }
  });

  function resolveRepoPath(folderValue) {
    const cleanValue = decodeURIComponent(folderValue.split(/[?#]/)[0])
      .replace(/^https?:\/\/[^/]+/i, '');

    const currentDirParts = window.location.pathname
      .replace(/^\/+/, '')
      .replace(/[^/]*$/, '')
      .split('/')
      .filter(Boolean);

    const stack = cleanValue.startsWith('/') ? [] : [...currentDirParts];

    for (const part of cleanValue.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') stack.pop();
      else stack.push(part);
    }

    return stack.join('/');
  }

  async function getFilesFromGitHubApi(folder) {
    const repoPath = resolveRepoPath(folder || '.');
    if (!repoPath) return null;

    const cacheKey = `gh_gallery:${owner}/${repo}@${branch}:${repoPath}`;
    try {
      const cachedRaw = localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (Date.now() - cached.time < cacheTtlMs && Array.isArray(cached.files)) {
          return cached.files;
        }
      }
    } catch (_) {}

    const encodedPath = repoPath.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;

    const response = await fetch(apiUrl, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!response.ok) return null;

    const items = await response.json();
    if (!Array.isArray(items)) return null;

    const files = items
      .filter(item => item.type === 'file')
      .map(item => item.name)
      .filter(name => extensions.has(name.split('.').pop().toLowerCase()));

    try {
      localStorage.setItem(cacheKey, JSON.stringify({ time: Date.now(), files }));
    } catch (_) {}

    return files;
  }

  async function getFilesFromDirectoryListing(folder) {
    const base = folder || '.';
    const response = await fetch(`${base}/`);
    if (!response.ok) throw new Error('Could not read the image folder');

    const html = await response.text();
    if (!/<a\s+[^>]*href=/i.test(html)) {
      throw new Error('Directory listing is not available');
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('a[href]')]
      .map(link => decodeURIComponent(link.getAttribute('href').split(/[?#]/)[0]))
      .filter(name => {
        const extension = name.split('.').pop().toLowerCase();
        return name !== '../' && extensions.has(extension);
      });
  }

  for (const grid of grids) {
    const rawFolder = (grid.dataset.imageFolder || '').trim();
    const folder = rawFolder.replace(/\/+$/, '');
    const label = grid.dataset.imageLabel || 'Image';

    try {
      let files = await getFilesFromGitHubApi(folder);
      if (files === null) {
        files = await getFilesFromDirectoryListing(folder);
      }

      files = [...new Set(files)].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
      );

      const imgBase = folder || '.';
      for (const [index, filename] of files.entries()) {
        const src = `${imgBase}/${encodeURIComponent(filename)}`;
        const alt = `${label} ${index + 1}`;
        const itemIdx = galleryItems.length;
        galleryItems.push({ src, alt });

        const figure = document.createElement('figure');
        const image = document.createElement('img');
        image.src = src;
        image.alt = alt;
        image.loading = 'lazy';
        image.addEventListener('click', () => openLightbox(itemIdx));
        figure.append(image);
        grid.append(figure);
      }

      if (files.length === 0) {
        const message = document.createElement('p');
        message.className = 'empty';
        message.textContent = 'No images yet.';
        grid.replaceWith(message);
      }
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'empty';
      message.textContent = 'Could not load images. Open this page through the local web server.';
      grid.replaceWith(message);
    }
  }
})();
