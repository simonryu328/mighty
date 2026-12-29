import { useEffect, useState } from 'preact/hooks';
import { Background, type Mood } from '../fx/Background';
import { STAGE_H, STAGE_W } from '../layout';
import { bossKey, match, screen, settings, ui } from '../store';
import { BossKey } from './BossKey';
import { Game } from './Game';
import { HowTo, RulesScreen, StatsScreen, Title } from './Screens';

/** Scales the fixed 1280×720 stage to fit the window. */
function useStageScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return scale;
}

export function App() {
  const scale = useStageScale();
  const s = settings.value;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
      if (e.key === 'Pause' || (!typing && (e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey)) {
        bossKey.value = !bossKey.value;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const h = match.value?.hand;
  const mood: Mood =
    screen.value !== 'game' || !h ? 'title' : ui.value.result ? 'result' : h.phase === 'play' ? 'play' : 'election';

  if (bossKey.value) return <BossKey onClose={() => (bossKey.value = false)} />;

  const scrolling = screen.value === 'rules' || screen.value === 'howto' || screen.value === 'stats';
  return (
    <div class={`app ${s.crt ? 'crt' : ''} ${s.reducedMotion ? 'still' : ''}`}>
      <Background mood={mood} still={s.reducedMotion} />
      {scrolling ? (
        <div class="scroll-page">
          {screen.value === 'rules' ? <RulesScreen /> : screen.value === 'howto' ? <HowTo /> : <StatsScreen />}
        </div>
      ) : (
        <div class="stage-wrap">
          <div class="stage" style={{ width: `${STAGE_W}px`, height: `${STAGE_H}px`, transform: `translate(-50%, -50%) scale(${scale})` }}>
            {screen.value === 'game' ? <Game /> : <Title />}
          </div>
        </div>
      )}
      <div class="rotate-hint">Turn your phone sideways for a bigger table.</div>
    </div>
  );
}
