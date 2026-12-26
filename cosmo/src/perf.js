// Development panel: open the page with ?perf to see it.
export default ({ R, quality, stats, count, times }) => {
  const el = Object.assign(document.createElement('pre'), { id: 'perf' }); document.body.append(el);
  return () => {
    const t = times(), i = R.info;
    el.textContent = [`quality     ${quality.level}${quality.auto ? ' (auto)' : ''}${quality.scale < 1 ? ' reduced' : ''}`, `turning     ${quality.fps ? quality.fps.toFixed(0) + ' FPS, ' + (1000 / quality.fps).toFixed(1) + ' ms' : 'turn the bag for 3 s'}`,
      `measured    ${Object.entries(quality.ms).map(([l, m]) => l + ' ' + m.toFixed(1) + ' ms').join(', ') || 'not yet'}`,
      `draw calls  ${i.render.calls}`, `triangles   ${i.render.triangles}`, `geometries  ${i.memory.geometries}`, `textures    ${i.memory.textures}`, `texture ms  ${stats.textureMs.toFixed(0)}`, `shape ms    ${t.geoMs.toFixed(0)}`, `material ms ${t.matMs.toFixed(1)}`, `frames      ${count.draws}`].join('\n');
  };
};
