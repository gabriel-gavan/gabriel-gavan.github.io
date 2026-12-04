import { GameScene } from './GameScene.js';

// the menus are filled in when the scene is built: wait (briefly) for the translations first
Promise.race([window.GI18N ? window.GI18N.ready : Promise.resolve(), new Promise(r => setTimeout(r, 2500))]).then(() => new GameScene());
