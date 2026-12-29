import { render } from 'preact';
import { App } from './components/App';
import { preloadSprites } from './sprites';
import './styles.css';

preloadSprites();
render(<App />, document.getElementById('app')!);
