import './style.css';
import { app } from './app';
import { screens } from './ui/dom';
import { showTitle, debugQuick } from './ui/screens/menu';
import { debugDrill, showTraining } from './ui/screens/training';
import { showCareer } from './ui/screens/career';
import { showAcademy } from './ui/screens/academy';
import { showSpinLab } from './ui/screens/spinlab';
import * as state from './game/state';
import * as career from './game/career';
import { initCloudSave } from './game/cloud';
import { toast } from './ui/dom';
import { showMainMenu } from './ui/screens/menu';

app.init();
screens.init(document.getElementById('ui')!);
const q = new URLSearchParams(location.search);
if (q.has('qm')) debugQuick(q.get('qm')!, q.get('auto') === '1', (Number(q.get('bo')) || 1) as 1 | 3 | 5 | 7);
else if (q.has('drill')) debugDrill(q.get('drill')!, q.get('auto') === '1');
else showTitle();

// claude.ai page: pull a newer save from the player's cloud storage, then keep it mirrored
void initCloudSave(() => {
  toast('Cloud save loaded', 'good');
  // re-draw the menu from the new save unless a match is running or the title screen is up
  if (!app.session || app.session.cfg.demo) {
    if (!document.querySelector('.title-screen')) showMainMenu();
  }
});
// handle for automated play-throughs and bug reports (devtools: Ctrl+Shift+I)
(window as unknown as Record<string, unknown>).__app = app;
(window as unknown as Record<string, unknown>).__game = { state, career, screens: { showCareer, showTraining, showAcademy, showSpinLab } };
