'use client';
import { useEffect, useRef, useState } from 'react';
import { Ticket, TicketPlus, Tickets } from 'lucide-react';

const emptyDrops = [];
const items = {
  protect: { name: '실패 방지권', Icon: Ticket },
  boost5: { name: '성공 +5%p권', Icon: TicketPlus },
  boost10: { name: '성공 +10%p권', Icon: Tickets },
};

// Mount once per run. Previously saved drops stay in the summary without replaying alerts.
export default function TrainingItemToast({ drops = emptyDrops }) {
  const seen = useRef(drops.length);
  const serial = useRef(0);
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    const fresh = drops.slice(seen.current);
    seen.current = drops.length;
    const counts = new Map();
    for (const drop of fresh) {
      if (items[drop.item]) counts.set(drop.item, (counts.get(drop.item) || 0) + 1);
    }
    if (counts.size) {
      const notices = [...counts].map(([item, count]) => ({
        item,
        count,
        id: ++serial.current,
      }));
      setQueue((current) => [...current, ...notices]);
    }
  }, [drops]);
  const notice = queue[0];
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setQueue((current) => current.slice(1)), 1800);
    return () => clearTimeout(timeout);
  }, [notice]);
  const item = notice && items[notice.item];
  return (
    <div className="training-item-notices" role="status" aria-live="polite" aria-atomic="true">
      {item && (
        <span className="training-item-toast" key={notice.id}>
          <item.Icon size={15} aria-hidden="true" />
          <span>{item.name}</span>
          <b>+{notice.count}</b>
          <small>획득</small>
        </span>
      )}
    </div>
  );
}
