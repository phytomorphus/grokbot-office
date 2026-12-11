import('./main.js').catch(async (error) => {
  console.warn('3D表示を開始できませんでした。', error);
  const [{createUI},{state,subscribe},{startFeed}] = await Promise.all([
    import('./ui.js'), import('./store.js'), import('./feed.js')
  ]);
  const stage = document.getElementById('stage');
  stage.replaceChildren();
  const fallback = document.createElement('p');
  fallback.id = 'view-fallback';
  fallback.textContent = '3D表示を開始できません。フロア切替と作業状況の確認はできます。';
  stage.append(fallback);
  document.documentElement.classList.add('no-3d');
  const ui = createUI(document.getElementById('ui'), {
    state,
    onFloor(team){ui.setSelected(null);ui.setFocus(team);},
    onSelect(id){ui.setSelected(id);if(id)ui.setFocus(state.bots.get(id)?.team ?? null);},
    onZoom(){},
  });
  subscribe(ui.render);
  startFeed();
});
