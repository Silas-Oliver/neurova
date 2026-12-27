import { createRoot, hydrateRoot } from 'react-dom/client';
import Home from './home/Home.jsx';
import './home/home.css';

const root = document.getElementById('page-home');

// A built page arrives with the home page already drawn, and React attaches to it. The dev
// server skips that step, so there it is drawn from nothing.
if (root.firstElementChild) hydrateRoot(root, <Home />);
else createRoot(root).render(<Home />);
