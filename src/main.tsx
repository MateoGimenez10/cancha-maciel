import React, { Component, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { PublicBooking } from './public-booking';
import { Admin } from './admin';
import { ReservationPage } from './reservation';
import './styles.css';
class ErrorBoundary extends Component<{children:ReactNode},{error:boolean}> {
  state={error:false};
  static getDerivedStateFromError(){return {error:true};}
  render(){return this.state.error?<main className="fatal"><h1>No pudimos abrir esta pantalla.</h1><p>Recargá para volver a intentar. Tu reserva se conserva en el servidor.</p><button className="button" onClick={()=>location.reload()}>Volver a cargar</button></main>:this.props.children;}
}
const path=location.pathname;
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary>{path.startsWith('/admin')?<Admin/>:path.startsWith('/reserva')?<ReservationPage/>:<PublicBooking/>}</ErrorBoundary></React.StrictMode>);

