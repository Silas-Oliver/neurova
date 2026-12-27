import { renderToString } from 'react-dom/server';
import Home from './home/Home.jsx';

export const render = () => renderToString(<Home />);
