// Landing page enhancements. Loaded in <head> (not deferred) so the .js class is set before first paint.
document.documentElement.classList.add('js');
document.addEventListener('DOMContentLoaded', () => {
  const draw = document.querySelector('[data-draw]');
  if (!draw || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -15% 0px' });
  draw.classList.add('will-draw');
  io.observe(draw);
});
