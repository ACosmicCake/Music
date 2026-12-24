/* Fits the mini layout to a 3-inch screen. The Jelly Star has 480 × 854 dots, but how many CSS px that makes depends on
   Android's display size (about 350 px across on Pan's), so the layout, drawn for 240 px, would come out small or not
   switch on at all. The screen is known by its dots, which no setting changes, and the page is then laid out 240 px
   across and scaled up to fill it, through the viewport tag, so media queries and window.innerWidth follow by themselves. */
export const MINI_W = 240;
/* How much to scale the page up: 1 unless the screen's short side has 500 dots or fewer. A desktop window at one dot
   per px is never one. */
export function miniScale(shortPx, dpr) {
  if (!(shortPx > 0) || !(dpr >= 1.25) || shortPx * dpr > 500) return 1;
  const z = Math.round(shortPx / MINI_W * 1000) / 1000;
  return z > 1.04 ? z : 1;
}
export function viewportTag(z) {
  // no user-scalable=no: Android's WebView then drops the scale. The width grows to the screen's own over the scale by itself.
  return z === 1 ? 'width=device-width,initial-scale=1,viewport-fit=cover'
    : `width=200,initial-scale=${z},minimum-scale=${z},maximum-scale=${z},viewport-fit=cover`;
}
/* Sets the scale and gives the page's size at it, which window.innerWidth may only show a moment later. */
export function fitScreen(allow) {
  const z = allow ? miniScale(Math.min(screen.width, screen.height), window.devicePixelRatio) : 1;
  const tag = document.querySelector('meta[name="viewport"]'), text = viewportTag(z), vv = window.visualViewport;
  const now = z === 1 && (!tag || tag.content === text) ? 1 : (vv && vv.scale) || 1;
  const size = { z, w: Math.round(window.innerWidth * now / z), tall: Math.round(window.innerHeight * now / z) };
  if (tag && tag.content !== text) tag.content = text;
  return size;
}
