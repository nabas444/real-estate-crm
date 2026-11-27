import { NavLink, useLocation } from 'react-router-dom';
import Icon from '../Icon.jsx';

export default function ModuleSwitcher() {
  const location = useLocation();
  const isCars = location.pathname.startsWith('/cars');

  return (
    <div className="cars-module-switcher" role="navigation" aria-label="Module switch">
      <NavLink
        to="/"
        className={`cars-module-btn ${!isCars ? 'active' : ''}`}
        title="Browse Real Estate Properties"
      >
        <Icon name="home" size={14} />
        <span>Properties</span>
      </NavLink>

      <NavLink
        to="/cars"
        className={`cars-module-btn ${isCars ? 'active' : ''}`}
        title="Browse Automotive Marketplace"
      >
        <Icon name="car" size={14} />
        <span>Cars</span>
      </NavLink>
    </div>
  );
}
