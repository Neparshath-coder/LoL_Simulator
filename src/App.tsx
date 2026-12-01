import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErrorBox, Loading } from './components/Status';
import { GameDataProvider, useGameData } from './data/useGameData';
import { BuildCalculator } from './pages/BuildCalculator';
import { Champions } from './pages/Champions';
import { Items } from './pages/Items';

interface Route { page: 'champions' | 'items' | 'build'; param?: string }

/** decodeURIComponent that never throws; a malformed value is kept raw (-> "not found" page). */
function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

function parseHash(hash: string): Route {
  const [, page, param] = hash.replace(/^#/, '').split('/');
  if (page === 'champions') return { page: 'champions', param: param ? safeDecode(param) : undefined };
  if (page === 'items') return { page: 'items' };
  return { page: 'build' };
}

function useRoute(): Route {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parseHash(hash);
}

function Content({ route }: { route: Route }) {
  const data = useGameData();
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <ErrorBox message={data.error ?? 'Unknown error'} onRetry={data.retry} />;
  if (route.page === 'items') return <Items />;
  if (route.page === 'build') return <BuildCalculator />;
  return <Champions selectedId={route.param} />;
}

function Nav({ route }: { route: Route }) {
  const { version } = useGameData();
  const link = (page: Route['page'], label: string) => (
    <a href={`#/${page}`} className={route.page === page ? 'active' : ''}>{label}</a>
  );
  return (
    <header className="nav">
      <strong>LoL Simulator</strong>
      {link('build', 'Build calculator')}
      {link('champions', 'Champions')}
      {link('items', 'Items')}
      <span className="muted small spacer">{version ? `Patch ${version}` : ''}</span>
    </header>
  );
}

export default function App() {
  const route = useRoute();
  return (
    <GameDataProvider>
      <Nav route={route} />
      <ErrorBoundary key={JSON.stringify(route)}>
        <main><Content route={route} /></main>
      </ErrorBoundary>
    </GameDataProvider>
  );
}
