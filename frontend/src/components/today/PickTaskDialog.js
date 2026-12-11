'use client';
/** "Pick a different task": choose which open task comes first. */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import Dialog from '@/components/ui/Dialog';
import { isDone, orderTasks, tileFor } from '@/lib/tasks';

export default function PickTaskDialog({ open, onClose, tasks, now, onPick }) {
  const t = useT();
  const choices = orderTasks(tasks).filter((task) => !isDone(task) && String(task.id) !== String(now?.id));
  return (
    <Dialog open={open} onClose={onClose} title={t('today.pickTitle')}>
      <ul className="pick-list">
        {choices.map((task) => {
          const tile = tileFor(task);
          return (
            <li key={task.id}>
              <button type="button" className="pick-btn" onClick={() => onPick(task.id)}>
                <span className="tile tile--44" style={{ background: tile.bg }}>
                  <Icon name={tile.icon} size={24} color={tile.ink} />
                </span>
                <span className="grow">{task.title}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="cta cta-secondary cta--56 w100" onClick={onClose}>{t('today.pickKeep')}</button>
    </Dialog>
  );
}
