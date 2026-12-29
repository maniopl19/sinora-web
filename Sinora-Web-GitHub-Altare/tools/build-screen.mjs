// Build committed browser assets. Run after installing the development tools listed in BUILD-COMPAT-FA.md.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
const tmp='tools/app-transpiled.js';
try {
  execFileSync('./node_modules/.bin/babel',['public/app.js','--config-file','./tools/babel.config.json','-o',tmp],{stdio:'inherit'});
  const minified=execFileSync('./node_modules/.bin/terser',[tmp,'--ecma','5','-c','-m'],{encoding:'utf8',maxBuffer:4*1024*1024});
  writeFileSync('public/app-core-tv15.js','window.__sinoraCoreStarted=true;\n(function(){\n'+minified+'\n}());\nwindow.__sinoraCoreFinished=true;');
  const sheets=['styles-compat.css','tv-layout.css','sinora-refresh.css','player-stage-v1.css','sinora-edition-v1.css','sinora-atelier-v1.css','sinora-screen-v1.css'];
  writeFileSync('public/sinora-tv13.css',sheets.map(f=>readFileSync('public/'+f,'utf8')).join(''));
} finally {try{unlinkSync(tmp);}catch{}}
