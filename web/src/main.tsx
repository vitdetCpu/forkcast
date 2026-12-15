import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Screen } from './screen/Screen';
import { Phone } from './phone/Phone';

// Two routes, no router: /screen is the projector, everything else is the phone.
const isScreen = location.pathname.replace(/\/+$/, '') === '/screen';
document.title = isScreen ? 'Forkcast · Big screen' : 'Forkcast';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isScreen ? <Screen /> : <Phone />}</StrictMode>,
);
