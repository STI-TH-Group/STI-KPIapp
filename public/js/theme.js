// Runs before the page is drawn, so the saved theme doesn't flash.
document.documentElement.dataset.theme = localStorage.getItem('sti-k-theme') === 'light' ? 'light' : 'dark';
