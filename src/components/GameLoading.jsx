import { Gamepad2, LoaderCircle } from 'lucide-react';

export default function GameLoading() {
  return (
    <section className="game-loading" role="status" aria-busy="true" aria-live="polite">
      <span className="game-loading-icon" aria-hidden="true">
        <Gamepad2 size={32} />
      </span>
      <span className="game-loading-label">
        <LoaderCircle size={17} aria-hidden="true" />
        게임을 불러오는 중…
      </span>
      <p>잠시만 기다려 주세요.</p>
    </section>
  );
}
