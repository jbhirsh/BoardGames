# Throwaway: times the frames of each page the lint draws, and lints every repeat.
import pathlib

root = pathlib.Path('.layout-lint-ci/visual-review/layout-lint')
probe = r"""new Promise((done) => {
  const t0 = performance.now();
  const images = [...document.images].filter((i) => i.loading !== 'lazy' && i.currentSrc);
  const r = { images: null, pending: images.filter((i) => !i.complete).length, frames: [], visibility: document.visibilityState };
  const cap = setTimeout(() => done(r), 120000);
  Promise.all(images.map((i) => i.complete ? 0 : new Promise((f) => { i.addEventListener('load', f); i.addEventListener('error', f); }))).then(() => {
    r.images = Math.round(performance.now() - t0);
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      r.frames.push(Math.round(now - last));
      last = now;
      if (r.frames.length < 6) requestAnimationFrame(step);
      else { clearTimeout(cap); done(r); }
    };
    requestAnimationFrame(step);
  });
})"""

capture = root / 'capture.ts'
text = capture.read_text()
mark = "    await page.evaluate(`${LOADED}.then("
assert text.count(mark) == 1
line = "    console.log('PROBE ' + JSON.stringify(await page.evaluate(String.raw`%s`)) + ` ${width}x${height} ${scheme} ${url.split('/').pop()}`);\n" % probe.replace('`', '')
capture.write_text(text.replace(mark, line + mark))

run = root / 'visual-run.ts'
text = run.read_text()
mark = 'const key = known?.key('
assert text.count(mark) == 1
run.write_text(text.replace(mark, 'const key = undefined && known?.key('))
