import React, { Component, lazy, Suspense, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { PublicBooking } from './public-booking';
import { appRoute } from './lib/routes';
import { NotFound } from './not-found';
import { Spinner } from './components';
import { ReservationPage } from './reservation';
import './styles.css';
class ErrorBoundary extends Component<{children:ReactNode},{error:boolean}> {
  state={error:false};
  static getDerivedStateFromError(){return {error:true};}
  render(){return this.state.error?<main className="fatal"><h1>No pudimos abrir esta pantalla.</h1><p>Recargá para volver a intentar. Tu reserva se conserva en el servidor.</p><button className="button" onClick={()=>location.reload()}>Volver a cargar</button></main>:this.props.children;}
}
const Admin=lazy(()=>import('./admin').then(module=>({default:module.Admin})));
const route=appRoute(location.pathname);
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><Suspense fallback={<main className="loading-page"><Spinner/></main>}>{route==='admin'?<Admin/>:route==='reservation'?<ReservationPage/>:route==='public'?<PublicBooking/>:<NotFound/>}</Suspense></ErrorBoundary></React.StrictMode>);

