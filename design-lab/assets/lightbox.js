(() => {
  const lightbox = document.getElementById('lightbox');
  if (!lightbox) return;
  const image = document.getElementById('lightboxImage');
  const caption = document.getElementById('lightboxCaption');
  const closeButton = document.getElementById('lightboxClose');
  document.querySelectorAll('[data-lightbox]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    image.src = link.href;
    image.alt = link.dataset.caption || '';
    caption.textContent = link.dataset.caption || '';
    lightbox.showModal();
  }));
  closeButton.addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', event => { if (event.target === lightbox) lightbox.close(); });
})();
