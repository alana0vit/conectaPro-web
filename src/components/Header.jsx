import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import logo from '../assets/logo.png';
import './Header.css';

function lerUsuarioStorage() {
  try {
    const raw = localStorage.getItem('@ConectaPro:user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem('@ConectaPro:user');
    return null;
  }
}

const Header = () => {
  const navigate = useNavigate();
  useLocation(); // Garante re-render ao navegar entre rotas (ex.: após login ou editar perfil)
  const [, setVersaoStorage] = useState(0);

  const user = lerUsuarioStorage();

  const fazerLogout = () => {
    localStorage.removeItem('@ConectaPro:user');
    setVersaoStorage((v) => v + 1);
    // replace: o botão "voltar" do navegador não leva de volta a uma tela logada.
    navigate('/', { replace: true });
  };

  const primeiroNome = (
    user?.name ||
    user?.email?.split('@')[0] ||
    'Usuário'
  )
    .trim()
    .split(/\s+/)[0];

  return (
    <header className="header">
      <div className="header-container">
        <Link to="/">
          <img src={logo} alt="ConectaPro Logo" className="logo-img" />
        </Link>

        <nav className="header-nav">
          <Link to="/faq" className="nav-link">FAQ</Link>

          {user ? (
            <div className="user-menu">
              {user.userType === 'CLIENT' && (
                <Link to="/lista-profissionais" className="nav-link">
                  Serviços
                </Link>
              )}

              {user.userType === 'PROFESSIONAL' && (
                <Link to="/planos" className="nav-link">
                  Planos
                </Link>
              )}

              <Link
                to={user.userType === 'CLIENT' ? "/dashboard-cliente" : "/dashboard-profissional"}
                className="nav-link"
              >
                Meu Painel
              </Link>

              <span className="user-greeting">
                Olá, {primeiroNome}
              </span>
              <button onClick={fazerLogout} className="btn-logout">Sair</button>
            </div>
          ) : (
            <div className="auth-buttons">
              <Link to="/login" className="btn-login">Entrar</Link>
              <Link to="/cadastro" className="btn-cadastro">Cadastre-se</Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Header;
