(async () => {
  const canvas = document.getElementById('game');
  const handlers = {};
  const metrics = () => ({
    windowWidth: canvas.clientWidth,
    windowHeight: canvas.clientHeight,
    screenHeight: canvas.clientHeight,
    pixelRatio: window.devicePixelRatio || 1,
    safeArea: { top: 0, bottom: canvas.clientHeight }
  });
  canvas.createImage = () => new Image();
  window.wx = {
    createCanvas: () => canvas,
    getWindowInfo: metrics,
    getStorageSync: key => JSON.parse(localStorage.getItem(key) || 'null'),
    setStorageSync: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
    onTouchStart: callback => { handlers.touch = callback; },
    onWindowResize: callback => window.addEventListener('resize', () => callback(metrics())),
    onHide: callback => { handlers.hide = callback; },
    onShow: callback => { handlers.show = callback; },
    createInnerAudioContext: () => {
      const audio = new Audio();
      return {
        set src(value) { audio.src = value; },
        onError(callback) { audio.addEventListener('error', callback); },
        seek(value) { audio.currentTime = value; },
        play() { audio.play().catch(() => {}); }
      };
    }
  };
  canvas.addEventListener('pointerdown', event => {
    const rect = canvas.getBoundingClientRect();
    handlers.touch?.({ changedTouches: [{ clientX: event.clientX - rect.left, clientY: event.clientY - rect.top }] });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handlers.hide?.();
    else handlers.show?.();
  });

  try {
    const sources = await Promise.all(['src/rules.js', 'src/view.js', 'game.js'].map(async path => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`加载 ${path} 失败`);
      return response.text();
    }));
    const modules = {};
    function execute(id, source) {
      const module = { exports: {} };
      const require = path => {
        const name = path.replace(/^\.\//, '').replace(/^src\//, '');
        if (!modules[name]) throw new Error(`找不到模块 ${path}`);
        return modules[name];
      };
      new Function('module', 'exports', 'require', source)(module, module.exports, require);
      modules[id] = module.exports;
    }
    execute('rules', sources[0]);
    execute('view', sources[1]);
    execute('game', sources[2]);
    window.previewGame = modules.game;
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'error';
    message.textContent = `游戏加载失败。请通过本地试玩服务打开页面。 ${error.message}`;
    document.querySelector('main').append(message);
  }
})();
