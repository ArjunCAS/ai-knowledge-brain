// Runs before the page is drawn, so a dark page never flashes white first.
// A file and not an inline script, because the content security policy blocks those.
const dark = matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? (dark ? 'dark' : 'light');
