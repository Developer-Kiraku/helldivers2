'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, ArrowRight, Shield, Flame, RotateCcw } from 'lucide-react';
import { Button } from './ui';
import GameResultShare from './GameResultShare';
import GameLoading from './GameLoading';
import Modal from './Modal';
import { useCommunity } from './CommunityProvider';
import { rpsHandStages, rpsMaxHandLevel, rpsEnhancementTiming } from '@/lib/rps-enhancement.mjs';
import { rpsHandWinBonusTiers } from '@/lib/rps-rules.mjs';
import { handAppearance, handArtworkUrl } from '@/lib/hand-artwork.mjs';
import { enhancementItems } from '@/lib/enhancement-items.mjs';

const number = (value) => value.toLocaleString('ko-KR');

function ForgeSuccessBurst({ level }) {
  const tier = Math.floor(level / 5);
  const count = 12 + tier * 6;
  return (
    <div className="hand-success-burst" aria-hidden="true">
      <span className="hand-success-flash" />
      {tier >= 2 && <span className="hand-success-rays" />}
      {Array.from({ length: 1 + tier }, (_, index) => (
        <span
          className="hand-success-wave"
          key={`wave-${index}`}
          style={{ '--burst-delay': `${index * 120}ms` }}
        />
      ))}
      {Array.from({ length: count }, (_, index) => (
        <i
          key={index}
          className="hand-success-particle"
          style={{
            '--spark-angle': `${(index * 360) / count}deg`,
            '--spark-distance': `${65 + tier * 17 + (index % 3) * 15}px`,
            '--spark-size': `${3 + tier + (index % 2)}px`,
            '--burst-delay': `${(index % 4) * 55}ms`,
          }}
        />
      ))}
    </div>
  );
}
export function EnchantedHand({ level = 0, compact = false, effect = '' }) {
  const tier = Math.floor(level / 5);
  return (
    <div
      className={`enchanted-hand tier-${tier} ${compact ? 'is-compact' : ''} ${effect}`}
      style={handAppearance(level).style}
      aria-hidden="true"
    >
      {effect === 'is-success' && !compact && <ForgeSuccessBurst level={level} />}
      <img
        className="enchanted-hand-art"
        src={handArtworkUrl(level, { radiant: effect === 'is-success', compact })}
        alt=""
        draggable={false}
      />
    </div>
  );
}

export default function RpsHandEnhancement() {
  const { api, user, syncPoints, role, actualRole } = useCommunity();
  const [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(null),
    [error, setError] = useState('');
  const [coolingDown, setCoolingDown] = useState(false);
  const [slowResponse, setSlowResponse] = useState(false);
  const [selectedItem, setSelectedItem] = useState('');
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [draftItem, setDraftItem] = useState('');
  const latestData = useRef(null);
  const alive = useRef(true),
    locked = useRef(false),
    pendingRef = useRef(null),
    revision = useRef(0);
  const storageKey = 'hd-rps-enhance:' + user.id;
  const remember = useCallback(
    (packet) => {
      pendingRef.current = packet;
      setPending(packet);
      try {
        packet
          ? sessionStorage.setItem(storageKey, JSON.stringify(packet))
          : sessionStorage.removeItem(storageKey);
      } catch {
        /* In-memory retry still works. */
      }
    },
    [storageKey],
  );
  const apply = useCallback(
    (result) => {
      latestData.current = result;
      setData(result);
      syncPoints(user.id, result.points);
    },
    [syncPoints, user.id],
  );
  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const packet = pendingRef.current;
    try {
      const result = await api(
        'games/rps/enhance' + (packet ? '?requestId=' + encodeURIComponent(packet.requestId) : ''),
      );
      if (!alive.current || version !== revision.current) return;
      apply(result);
      if (packet && result.result?.requestId === packet.requestId) {
        remember(null);
        setSelectedItem('');
        setError('');
      }
    } catch (err) {
      if (alive.current && version === revision.current) setError(err.message);
    }
  }, [api, apply, remember]);
  useEffect(() => {
    alive.current = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (saved && typeof saved.requestId === 'string' && Number.isInteger(saved.expectedVersion)) {
        remember(saved);
        setSelectedItem(saved.item || '');
      }
    } catch {
      /* Fall back to server state. */
    }
    void refresh();
    return () => {
      alive.current = false;
      ++revision.current;
    };
  }, [storageKey, refresh, remember]);
  async function enhance() {
    const current = latestData.current;
    if (locked.current || !current || role !== actualRole) return;
    locked.current = true;
    ++revision.current;
    setBusy(true);
    setSlowResponse(false);
    setError('');
    setData((current) => ({ ...current, result: null }));
    const packet = pendingRef.current || {
      requestId: crypto.randomUUID(),
      expectedVersion: current.hand.version,
      item: selectedItem || null,
    };
    remember(packet);
    const started = Date.now(),
      controller = new AbortController();
    let retryReadyAt = null;
    const timeout = setTimeout(() => controller.abort(), 15000);
    const slowTimer = setTimeout(() => {
      if (alive.current) setSlowResponse(true);
    }, 2000);
    try {
      const result = await api('games/rps/enhance', {
        method: 'POST',
        body: packet,
        signal: controller.signal,
        onResponse: (response) => {
          const value = response.headers.get('X-Enhancement-Retry-After-Ms');
          const remaining = Number(value);
          if (value !== null && Number.isFinite(remaining) && remaining >= 0 && remaining <= 1000)
            retryReadyAt = Date.now() + remaining;
        },
      });
      clearTimeout(slowTimer);
      if (alive.current) setSlowResponse(false);
      const timing = rpsEnhancementTiming((result.result?.from ?? current.hand.level) + 1);
      retryReadyAt ??= Date.now() + timing.retryMs;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, timing.durationMs - (Date.now() - started))),
      );
      if (!alive.current) return;
      apply(result);
      remember(null);
      setSelectedItem('');
      setBusy(false);
      const remaining = retryReadyAt - Date.now();
      if (remaining > 0) {
        setCoolingDown(true);
        await new Promise((resolve) => setTimeout(resolve, remaining));
      }
    } catch (err) {
      if (!alive.current) return;
      if (err.status >= 400 && err.status < 500) {
        remember(null);
        setSelectedItem('');
        void refresh();
      }
      setError(
        err.name === 'AbortError'
          ? '응답이 늦어지고 있습니다. 같은 강화 요청을 다시 확인해주세요.'
          : err.message,
      );
    } finally {
      clearTimeout(timeout);
      clearTimeout(slowTimer);
      locked.current = false;
      if (alive.current) setBusy(false);
      if (alive.current) setCoolingDown(false);
      if (alive.current) setSlowResponse(false);
    }
  }
  const level = data?.hand.level || 0,
    stage = rpsHandStages[level],
    next = rpsHandStages[level + 1],
    result = data?.result;
  const wallet = data?.points.current ?? 0;
  const selected = enhancementItems.find((item) => item.id === selectedItem);
  const draft = enhancementItems.find((item) => item.id === draftItem);
  const totalItems = enhancementItems.reduce(
    (sum, item) => sum + (data?.inventory?.[item.id] || 0),
    0,
  );
  const pickerDisabled = busy || coolingDown || Boolean(pending) || role !== actualRole || !next;
  const draftUnavailable =
    draft && (!data?.inventory?.[draft.id] || (draft.id === 'protect' && !next?.failureDrop));
  const shownChance = next ? Math.min(100, next.successPercent + (selected?.bonus || 0)) : 100;
  const effect = busy
    ? slowResponse
      ? ''
      : 'is-forging'
    : result
      ? result.success
        ? 'is-success'
        : 'is-failure'
      : '';
  if (!data && !error) return <GameLoading />;
  return (
    <section className="hand-enhancement-page rps-enhancement-modal">
      <header className="hand-page-heading">
        <h1>
          <Sparkles size={27} /> 손 강화
        </h1>
        <p>가위바위보 승률과 슈퍼 지구 소탕 훈련의 탄 집중도를 높여보세요.</p>
      </header>
      <div className="hand-forge-heading">
        <span>ARCANE FORGE</span>
        <small>최대 +{rpsMaxHandLevel}</small>
      </div>
      <div
        className={`hand-forge-stage ${effect}`}
        style={handAppearance(level).style}
        key={busy ? 'forging' : result?.requestId || 'idle'}
      >
        <div className="hand-forge-visual">
          <EnchantedHand level={level} effect={effect} />
          <span className="hand-level">+{level}</span>
          <h2>{stage.name}</h2>
          <p className="hand-forge-success">
            {next ? (
              <>
                강화 성공 확률 <strong>{shownChance}%</strong>
              </>
            ) : (
              '최고 강화 달성'
            )}
          </p>
        </div>
        <div className={`hand-forge-result ${effect}`} role="status" aria-live="polite">
          {busy ? (
            <>
              <Flame size={18} />{' '}
              {slowResponse ? '서버 응답을 기다리고 있습니다…' : '손에 마력을 새기고 있습니다…'}
            </>
          ) : result ? (
            <>
              <Sparkles size={18} />
              <span>
                <b className="hand-forge-result-title">
                  {result.success ? '강화 성공!' : '강화 실패'}
                </b>{' '}
                <strong>
                  +{result.from} → +{result.to}
                </strong>
                {!result.success && result.from === result.to && ' · 단계 유지'}
                {result.protected && ' · 방지권 적용'}
                {result.itemConsumed && ' · 아이템 1개 사용'}
              </span>
            </>
          ) : (
            <>
              <Shield size={17} /> 강화 효과는 가위·바위·보 모두에 적용됩니다.
            </>
          )}
        </div>
      </div>
      <Button
        type="button"
        className="hand-item-trigger"
        disabled={!data || pickerDisabled}
        aria-haspopup="dialog"
        aria-expanded={itemPickerOpen}
        onClick={() => {
          setDraftItem(selectedItem);
          setItemPickerOpen(true);
        }}
      >
        <Shield size={19} />
        <span>
          <strong>
            강화 아이템 <b>총 {number(totalItems)}개</b>
          </strong>
          <small>
            방지 {number(data?.inventory?.protect || 0)} · +5%p{' '}
            {number(data?.inventory?.boost5 || 0)} · +10%p {number(data?.inventory?.boost10 || 0)}
          </small>
        </span>
        <ArrowRight size={17} />
      </Button>
      <p className="hand-item-applied" role="status">
        {selected ? `이번 강화 적용: ${selected.name}` : '이번 강화: 아이템 미사용'}
      </p>
      {itemPickerOpen && (
        <Modal
          title="강화 아이템 선택"
          className="hand-item-modal"
          onClose={() => setItemPickerOpen(false)}
          footer={
            <>
              <Button type="button" onClick={() => setItemPickerOpen(false)}>
                취소
              </Button>
              <Button
                type="button"
                className="primary"
                disabled={pickerDisabled || Boolean(draftUnavailable)}
                onClick={() => {
                  setSelectedItem(draftItem);
                  setItemPickerOpen(false);
                }}
              >
                적용하기
              </Button>
            </>
          }
        >
          <fieldset className="hand-item-inventory" disabled={pickerDisabled}>
            <legend>
              <Shield size={17} /> 강화 아이템
            </legend>
            <p>
              차저·타이탄·드래곤 로치 처치 시 1% 확률로 획득합니다. 이번 강화에 1종을 선택하세요.
            </p>
            <div className="hand-item-options">
              <button type="button" aria-pressed={!draftItem} onClick={() => setDraftItem('')}>
                아이템 사용 안 함
              </button>
              {enhancementItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={draftItem === item.id}
                  disabled={
                    !data?.inventory?.[item.id] || (item.id === 'protect' && !next?.failureDrop)
                  }
                  onClick={() => setDraftItem(item.id)}
                >
                  <strong>
                    {item.name}
                    <span>{number(data?.inventory?.[item.id] || 0)}개</span>
                  </strong>
                  <small>{item.description}</small>
                </button>
              ))}
            </div>
            {next && draft?.bonus > 0 && (
              <p className="hand-item-preview">
                이번 성공률 {next?.successPercent}% →{' '}
                {Math.min(100, next.successPercent + draft.bonus)}% (최대 100%)
              </p>
            )}
          </fieldset>
          <p className="hand-item-modal-hint">
            적용하기는 아이템 선택만 저장합니다. 실제 강화 시 규칙에 따라 1개를 소모합니다.
          </p>
        </Modal>
      )}
      {next ? (
        <>
          <div className="hand-forge-next">
            <span>다음 강화</span>
            <strong>
              +{level} → +{next.level} · {next.name}
            </strong>
            <ArrowRight size={17} />
          </div>
          <dl className="hand-forge-stats">
            <div>
              <dt>강화 비용</dt>
              <dd>
                {number(next.cost)} <small>P</small>
              </dd>
            </div>
            <div>
              <dt>실패 시</dt>
              <dd>{next.failureDrop ? `-${next.failureDrop}강` : '단계 유지'}</dd>
            </div>
          </dl>
          <Button
            type="button"
            className="hand-forge-button"
            disabled={
              !data ||
              busy ||
              coolingDown ||
              role !== actualRole ||
              (!pending && wallet < next.cost)
            }
            aria-busy={busy}
            onClick={enhance}
          >
            {pending && !busy ? <RotateCcw size={18} /> : <Sparkles size={18} />}
            {busy
              ? slowResponse
                ? '서버 결과 확인 중…'
                : '강화 중…'
              : pending
                ? '강화 결과 다시 확인'
                : `+${next.level} 강화 · ${number(next.cost)}P`}
          </Button>
          <p className="hand-forge-wallet">
            보유 {number(wallet)}P
            {data && wallet < next.cost && !pending ? ' · 포인트가 부족합니다.' : ''}
          </p>
        </>
      ) : (
        <div className="hand-forge-max">
          <Sparkles size={22} />
          <strong>최고 단계에 도달했습니다</strong>
          <span>창세의 마력이 손에 깃들었습니다.</span>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!data && !busy && (
        <Button type="button" onClick={refresh}>
          강화 정보 다시 불러오기
        </Button>
      )}
      {data && !busy && !pending && (
        <div className="hand-forge-share">
          <GameResultShare
            game="rps-hand"
            resultId={String(data.hand.version)}
            label="내 손 강화 공유"
          />
        </div>
      )}
      <details className="hand-forge-guide">
        <summary>강화 확률과 규칙 보기</summary>
        <p>
          손 강화는{' '}
          {rpsHandWinBonusTiers
            .map((tier) => `${tier.from}~${tier.to}강 +${tier.percent}%p`)
            .join(', ')}
          씩 단계마다 승리 확률이 누적 상승합니다. 증가분만큼 무승부와 패배 확률이 함께 줄어듭니다.
        </p>
        <p>
          도전하는 목표 단계 기준으로 +1~5 실패 시 유지, +6~10 실패 시 -1강, +11~30 실패 시
          -2강입니다. 성공·실패 모두 비용을 사용하며 도전 횟수는 소모하지 않습니다.
        </p>
        <div className="hand-forge-table">
          <table>
            <thead>
              <tr>
                <th>강화 단계</th>
                <th>성공 확률</th>
                <th>비용</th>
                <th>실패</th>
              </tr>
            </thead>
            <tbody>
              {rpsHandStages.slice(1).map((item) => (
                <tr key={item.level} className={item.level === next?.level ? 'is-current' : ''}>
                  <th>
                    +{item.level - 1} → +{item.level}
                  </th>
                  <td>{item.successPercent}%</td>
                  <td>{number(item.cost)}P</td>
                  <td>{item.failureDrop ? `-${item.failureDrop}강` : '유지'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
