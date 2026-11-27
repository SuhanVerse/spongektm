import { loadPlan } from './store.js';

const count = document.getElementById('navSavedCount');
if (count) {
  const plan = loadPlan();
  const total = plan?.saved.length ?? 0;
  count.hidden = total === 0;
  count.textContent = String(total);
}
